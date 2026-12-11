import { newId, store } from '../core/store';
import { badRequest, conflict, notFound } from '../core/errors';
import type { RecordData, Row, Tenant } from '../core/types';
import type { Field, ModuleDef, RuleContext } from '../modules/types';
import { verticals } from '../modules';

export function rowsOf(tenantId: string, module: string): Row[] {
  return store.db.records[tenantId]?.[module] ?? [];
}

export function ruleContext(tenantId: string, editingId?: string): RuleContext {
  return {
    editingId,
    rows: (module) => rowsOf(tenantId, module),
    find: (module, key, value) => rowsOf(tenantId, module).find((r) => r[key] === value),
    sum: (module, field, where) =>
      rowsOf(tenantId, module).reduce(
        (total, r) => (r.id !== editingId && where(r) ? total + (Number(r[field]) || 0) : total),
        0,
      ),
  };
}

/** Adds read-time fields. */
export function present(tenantId: string, module: ModuleDef, row: Row): Row {
  return module.derive ? { ...row, ...module.derive(row, ruleContext(tenantId)) } : row;
}

export function listRows(tenantId: string, module: ModuleDef): Row[] {
  const key = module.dateKey;
  return rowsOf(tenantId, module.key)
    .map((r) => present(tenantId, module, r))
    .sort((a, b) =>
      key && a[key] !== b[key] ? String(b[key]).localeCompare(String(a[key])) : b.createdAt.localeCompare(a.createdAt),
    );
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function coerce(field: Field, raw: unknown, errors: Record<string, string>): unknown {
  const empty = raw === undefined || raw === null || raw === '' || (Array.isArray(raw) && raw.length === 0);
  if (empty) {
    if (field.required && !field.auto) errors[field.key] = `${field.label} is required.`;
    return field.type === 'number' || field.type === 'money' ? 0 : field.type === 'lines' ? [] : '';
  }
  if (field.type === 'number' || field.type === 'money') {
    const value = typeof raw === 'number' ? raw : Number(String(raw).replace(/,/g, ''));
    if (!Number.isFinite(value)) errors[field.key] = `${field.label} must be a number.`;
    else if (field.min !== undefined && value < field.min) errors[field.key] = `${field.label} must be at least ${field.min}.`;
    else if (field.max !== undefined && value > field.max) errors[field.key] = `${field.label} must be at most ${field.max}.`;
    return value;
  }
  if (field.type === 'lines') {
    if (!Array.isArray(raw) || raw.length > 100 || raw.some((l) => !l || typeof l !== 'object')) {
      errors[field.key] = 'Items are not in the expected format.';
      return [];
    }
    return raw;
  }
  const value = String(raw).trim();
  if (value.length > 2000) errors[field.key] = `${field.label} is too long.`;
  if (field.type === 'date' && (!DATE.test(value) || Number.isNaN(Date.parse(value)))) {
    errors[field.key] = `${field.label} must be a date (YYYY-MM-DD).`;
  }
  if (field.type === 'email' && !EMAIL.test(value)) errors[field.key] = 'Enter a valid email address.';
  if (field.type === 'select' && !field.options!.includes(value)) {
    errors[field.key] = `Choose one of: ${field.options!.join(', ')}.`;
  }
  return value;
}

function nextNumber(rows: Row[], field: Field): string {
  const pattern = new RegExp(`^${field.auto}-(\\d+)$`);
  const highest = rows.reduce((max, r) => {
    const match = pattern.exec(String(r[field.key]));
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return `${field.auto}-${String(highest + 1).padStart(4, '0')}`;
}

/** Other records that point at this one. */
function referencesTo(tenant: Tenant, module: ModuleDef, row: Row) {
  const found: { module: ModuleDef; row: Row }[] = [];
  for (const other of verticals[tenant.vertical].modules) {
    for (const field of other.fields) {
      if (field.ref?.module !== module.key) continue;
      const value = row[field.ref.key];
      for (const r of rowsOf(tenant.id, other.key)) {
        if (r[field.key] === value) found.push({ module: other, row: r });
      }
    }
    if (other.fields.some((f) => f.type === 'lines') && module.key === 'products') {
      for (const r of rowsOf(tenant.id, other.key)) {
        if ((r.items as { sku: string }[] | undefined)?.some((l) => l.sku === row.sku)) found.push({ module: other, row: r });
      }
    }
  }
  return found;
}

/** Applies a change, and undoes it if it would leave a new negative balance. */
function guardBalances(tenant: Tenant, apply: () => void, undo: () => void) {
  const check = () => verticals[tenant.vertical].invariants(ruleContext(tenant.id));
  const already = new Set(check());
  apply();
  const broken = check().find((message) => !already.has(message));
  if (broken) {
    undo();
    throw conflict(broken);
  }
}

/**
 * Validates and builds a record from client input. Only declared, non-computed
 * fields are read from the input; everything else is ignored.
 */
function build(tenant: Tenant, module: ModuleDef, input: RecordData, existing?: Row): RecordData {
  const errors: Record<string, string> = {};
  const rows = rowsOf(tenant.id, module.key);
  const ctx = ruleContext(tenant.id, existing?.id);
  const data: RecordData = {};

  for (const field of module.fields) {
    if (field.computed) continue;
    let raw = Object.prototype.hasOwnProperty.call(input, field.key) ? input[field.key] : existing?.[field.key];
    if (!existing && (raw === undefined || raw === '') && field.default !== undefined) raw = field.default;
    data[field.key] = coerce(field, raw, errors);
  }

  for (const field of module.fields) {
    const value = data[field.key];
    if (field.auto && !value) data[field.key] = existing?.[field.key] || nextNumber(rows, field);
    if (field.unique && data[field.key] && rows.some((r) => r.id !== existing?.id && String(r[field.key]).toLowerCase() === String(data[field.key]).toLowerCase())) {
      errors[field.key] = `${field.label} "${data[field.key]}" is already used.`;
    }
    if (field.ref && value && !ctx.find(field.ref.module, field.ref.key, value)) {
      errors[field.key] = `No matching record for "${value}".`;
    }
  }

  if (!Object.keys(errors).length) {
    Object.assign(data, module.compute?.(data, ctx) ?? {});
    Object.assign(errors, module.validate?.(data, ctx) ?? {});
  }
  if (Object.keys(errors).length) {
    throw badRequest(Object.values(errors)[0], errors);
  }
  // Items may have been normalised by compute.
  return data;
}

export function createRow(tenant: Tenant, module: ModuleDef, input: RecordData, userName: string): Row {
  const data = build(tenant, module, input);
  const row: Row = { ...data, id: newId('rec'), createdAt: new Date().toISOString(), createdBy: userName };
  const bucket = (store.db.records[tenant.id] ??= {});
  (bucket[module.key] ??= []).push(row);
  return row;
}

export function getRow(tenantId: string, module: ModuleDef, id: string): Row {
  const row = rowsOf(tenantId, module.key).find((r) => r.id === id);
  if (!row) throw notFound(`${module.singular} not found.`);
  return row;
}

export function updateRow(tenant: Tenant, module: ModuleDef, id: string, input: RecordData, userName: string): Row {
  const row = getRow(tenant.id, module, id);
  const data = build(tenant, module, input, row);

  const referenced = referencesTo(tenant, module, row);
  for (const other of verticals[tenant.vertical].modules) {
    for (const field of other.fields) {
      if (field.ref?.module !== module.key) continue;
      const key = field.ref.key;
      if (data[key] !== row[key] && referenced.some((x) => x.module.key === other.key)) {
        throw conflict(`Cannot rename: ${other.label.toLowerCase()} already refer to "${row[key]}".`);
      }
    }
  }

  const before = { ...row };
  guardBalances(tenant, () => Object.assign(row, data, { updatedAt: new Date().toISOString(), updatedBy: userName }), () => {
    for (const key of Object.keys(row)) delete row[key];
    Object.assign(row, before);
  });
  return row;
}

export function deleteRow(tenant: Tenant, module: ModuleDef, id: string): Row {
  const row = getRow(tenant.id, module, id);
  const used = referencesTo(tenant, module, row);
  if (used.length) {
    const first = used[0];
    throw conflict(
      `Cannot delete: ${used.length} record(s) depend on it, starting with ${first.module.singular.toLowerCase()} ${first.row[first.module.titleKey]}.`,
    );
  }
  const bucket = store.db.records[tenant.id];
  const before = bucket[module.key];
  guardBalances(
    tenant,
    () => { bucket[module.key] = before.filter((r) => r.id !== id); },
    () => { bucket[module.key] = before; },
  );
  return row;
}

export { referencesTo };
