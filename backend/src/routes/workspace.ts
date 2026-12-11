import { Router, type Request } from 'express';
import { assertCan, requirePermission, requireSession } from '../auth/guard';
import { badRequest, forbidden, notFound } from '../core/errors';
import { store } from '../core/store';
import { findModule, verticals } from '../modules';
import type { ModuleDef } from '../modules/types';
import { can } from '../rbac/permissions';
import { audit } from '../services/audit';
import { dashboardFor, financeReport, trace } from '../services/insights';
import { createRow, deleteRow, getRow, listRows, present, rowsOf, updateRow } from '../services/records';
import { teamRoutes } from './team';

export const workspaceRoutes = Router();
workspaceRoutes.use(requireSession('workspace'));
workspaceRoutes.use(teamRoutes);

function moduleFrom(req: Request): ModuleDef {
  const module = findModule(req.auth!.tenant!.vertical, req.params.module);
  if (!module) throw notFound('Unknown module.');
  return module;
}

/** What this person's workspace contains. Drives the navigation and every form. */
workspaceRoutes.get('/meta', (req, res) => {
  const { tenant, permissions } = req.auth!;
  const vertical = verticals[tenant!.vertical];
  const modules = vertical.modules
    .filter((m) => can(permissions, `${m.key}:view`))
    .map(({ compute, validate, derive, ...m }) => m);
  res.json({ vertical: vertical.key, groups: vertical.groups, modules });
});

workspaceRoutes.get('/dashboard', (req, res) => {
  res.json(dashboardFor(req.auth!.tenant!, req.auth!.permissions));
});

workspaceRoutes.get('/finance', requirePermission('finance:view'), (req, res) => {
  res.json(financeReport(req.auth!.tenant!));
});

workspaceRoutes.get('/search', (req, res) => {
  const q = String(req.query.q ?? '').trim().toLowerCase();
  if (q.length < 2) return res.json({ results: [] });
  const { tenant, permissions } = req.auth!;
  const results: { module: string; label: string; id: string; title: string }[] = [];
  for (const module of verticals[tenant!.vertical].modules) {
    if (!can(permissions, `${module.key}:view`)) continue;
    let count = 0;
    for (const row of rowsOf(tenant!.id, module.key)) {
      const hit = module.fields.some((f) => String(row[f.key] ?? '').toLowerCase().includes(q));
      if (!hit) continue;
      results.push({ module: module.key, label: module.singular, id: row.id, title: String(row[module.titleKey]) });
      if (++count === 5) break;
    }
  }
  res.json({ results: results.slice(0, 30) });
});

workspaceRoutes.get('/records/:module', (req, res) => {
  const module = moduleFrom(req);
  assertCan(req, `${module.key}:view`);
  res.json({ rows: listRows(req.auth!.tenant!.id, module) });
});

/**
 * Choices for a reference field. Allowed to anyone who can write the form that
 * uses it, even without view access to the referenced module.
 */
workspaceRoutes.get('/records/:module/options/:field', (req, res) => {
  const module = moduleFrom(req);
  const { tenant, permissions } = req.auth!;
  if (!['create', 'edit', 'view'].some((a) => can(permissions, `${module.key}:${a}`))) throw forbidden();
  const field = module.fields.find((f) => f.key === req.params.field);
  if (field?.type === 'lines') {
    const products = findModule(tenant!.vertical, 'products')!;
    return res.json({
      options: listRows(tenant!.id, products).map((p) => ({ value: p.sku, label: p.name, price: p.price, stock: p.on_hand })),
    });
  }
  if (!field?.ref) throw notFound('Unknown field.');
  const target = findModule(tenant!.vertical, field.ref.module)!;
  const hint = target.fields.find((f) => ['name', 'item', 'customer', 'supplier'].includes(f.key) && f.key !== field.ref!.key);
  res.json({
    options: rowsOf(tenant!.id, target.key).map((r) => ({
      value: r[field.ref!.key],
      label: hint ? `${r[field.ref!.key]} (${r[hint.key]})` : String(r[field.ref!.key]),
    })).reverse(),
  });
});

workspaceRoutes.get('/records/:module/:id', (req, res) => {
  const module = moduleFrom(req);
  assertCan(req, `${module.key}:view`);
  const { tenant, permissions } = req.auth!;
  const row = present(tenant!.id, module, getRow(tenant!.id, module, req.params.id));
  res.json({ row, trace: trace(tenant!, module.key, row.id, permissions) });
});

function assertApproval(req: Request, module: ModuleDef, nextStatus: unknown, previous?: unknown) {
  const approval = module.status?.approval ?? [];
  const changed = nextStatus !== undefined && nextStatus !== previous;
  const leaving = previous !== undefined && approval.includes(String(previous));
  if (changed && (approval.includes(String(nextStatus)) || leaving)) assertCan(req, `${module.key}:approve`);
}

workspaceRoutes.post('/records/:module', (req, res) => {
  const module = moduleFrom(req);
  assertCan(req, `${module.key}:create`);
  assertApproval(req, module, req.body?.[module.status?.key ?? '']);
  const { tenant, user } = req.auth!;
  const row = store.mutate(() => {
    const created = createRow(tenant!, module, req.body ?? {}, user.name);
    audit(user, 'created', module.singular.toLowerCase(), String(created[module.titleKey]));
    return created;
  });
  res.status(201).json({ row: present(tenant!.id, module, row) });
});

/** Bulk import. All rows are accepted or none are. */
workspaceRoutes.post('/records/:module/import', (req, res) => {
  const module = moduleFrom(req);
  assertCan(req, `${module.key}:create`);
  const rows = req.body?.rows;
  if (!Array.isArray(rows) || !rows.length || rows.length > 500) throw badRequest('Send between 1 and 500 rows.');
  const { tenant, user } = req.auth!;
  const bucket = (store.db.records[tenant!.id] ??= {});
  const before = [...(bucket[module.key] ?? [])];
  try {
    rows.forEach((input, index) => {
      try {
        assertApproval(req, module, input?.[module.status?.key ?? ''] || undefined);
        createRow(tenant!, module, input ?? {}, user.name);
      } catch (err) {
        (err as Error).message = `Row ${index + 1}: ${(err as Error).message}`;
        throw err;
      }
    });
  } catch (err) {
    bucket[module.key] = before;
    throw err;
  }
  store.mutate(() => audit(user, 'imported', module.label.toLowerCase(), `${rows.length} rows`));
  res.status(201).json({ imported: rows.length });
});

workspaceRoutes.patch('/records/:module/:id', (req, res) => {
  const module = moduleFrom(req);
  assertCan(req, `${module.key}:edit`);
  const { tenant, user } = req.auth!;
  const existing = getRow(tenant!.id, module, req.params.id);
  const statusKey = module.status?.key ?? '';
  assertApproval(req, module, req.body?.[statusKey], existing[statusKey]);
  // Once approved, only an approver may change the record at all.
  if (module.status?.approval?.includes(String(existing[statusKey]))) assertCan(req, `${module.key}:approve`);
  const row = store.mutate(() => {
    const updated = updateRow(tenant!, module, req.params.id, req.body ?? {}, user.name);
    audit(user, 'updated', module.singular.toLowerCase(), String(updated[module.titleKey]));
    return updated;
  });
  res.json({ row: present(tenant!.id, module, row) });
});

workspaceRoutes.delete('/records/:module/:id', (req, res) => {
  const module = moduleFrom(req);
  assertCan(req, `${module.key}:delete`);
  const { tenant, user } = req.auth!;
  store.mutate(() => {
    const removed = deleteRow(tenant!, module, req.params.id);
    audit(user, 'deleted', module.singular.toLowerCase(), String(removed[module.titleKey]));
  });
  res.json({ ok: true });
});
