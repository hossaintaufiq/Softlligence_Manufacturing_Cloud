import { Router, type Request } from 'express';
import { requirePermission, requireSession } from '../auth/guard';
import { assertStrongPassword, hashPassword } from '../auth/passwords';
import { revokeSessions } from '../auth/sessions';
import { badRequest, conflict, forbidden, notFound } from '../core/errors';
import { newId, store } from '../core/store';
import type { Tenant, User, Vertical } from '../core/types';
import { verticals } from '../modules';
import { PLATFORM_ROLES, ownerRoleId, roleName, rolesForTenant } from '../rbac/permissions';
import { audit } from '../services/audit';

export const platformRoutes = Router();
platformRoutes.use(requireSession('platform'));

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PLANS = ['Starter', 'Growth', 'Enterprise'];
const STATUSES = ['active', 'trial', 'suspended'];

const recordCount = (tenantId: string) =>
  Object.values(store.db.records[tenantId] ?? {}).reduce((a, rows) => a + rows.length, 0);

const tenantSummary = (t: Tenant) => ({
  ...t,
  users: store.db.users.filter((u) => u.tenantId === t.id).length,
  records: recordCount(t.id),
});

const publicUser = (u: User) => ({
  id: u.id, name: u.name, email: u.email, portal: u.portal, roleId: u.roleId, roleName: roleName(u.roleId),
  tenantId: u.tenantId ?? null,
  tenantName: store.db.tenants.find((t) => t.id === u.tenantId)?.name ?? null,
  status: u.status, locked: (u.lockedUntil ?? 0) > Date.now(), lastLoginAt: u.lastLoginAt ?? null,
});

function tenantFor(req: Request): Tenant {
  const tenant = store.db.tenants.find((t) => t.id === req.params.id);
  if (!tenant) throw notFound('Company not found.');
  return tenant;
}

platformRoutes.get('/overview', requirePermission('tenants:view'), (_req, res) => {
  const { db } = store;
  const now = Date.now();
  res.json({
    companies: db.tenants.length,
    activeCompanies: db.tenants.filter((t) => t.status !== 'suspended').length,
    users: db.users.filter((u) => u.portal === 'workspace').length,
    liveSessions: db.sessions.filter((s) => s.expiresAt > now).length,
    records: db.tenants.reduce((a, t) => a + recordCount(t.id), 0),
    byProduct: (Object.keys(verticals) as Vertical[]).map((v) => ({
      label: verticals[v].name, value: db.tenants.filter((t) => t.vertical === v).length,
    })),
    byPlan: PLANS.map((p) => ({ label: p, value: db.tenants.filter((t) => t.plan === p).length })),
    recent: db.audit.slice(0, 10).map((e) => ({
      ...e, tenantName: db.tenants.find((t) => t.id === e.tenantId)?.name ?? 'Platform',
    })),
  });
});

platformRoutes.get('/tenants', requirePermission('tenants:view'), (_req, res) => {
  res.json({ tenants: store.db.tenants.map(tenantSummary) });
});

platformRoutes.get('/tenants/:id', requirePermission('tenants:view'), (req, res) => {
  const tenant = tenantFor(req);
  res.json({
    tenant: tenantSummary(tenant),
    users: store.db.users.filter((u) => u.tenantId === tenant.id).map(publicUser),
    modules: verticals[tenant.vertical].modules.map((m) => ({
      label: m.label, records: store.db.records[tenant.id]?.[m.key]?.length ?? 0,
    })),
  });
});

/** Creates a company, its built-in roles and its first owner. */
platformRoutes.post('/tenants', requirePermission('tenants:manage'), (req, res) => {
  const { name, vertical, plan, currency = 'BDT', ownerName, ownerEmail, ownerPassword } = req.body ?? {};
  const errors: Record<string, string> = {};
  if (typeof name !== 'string' || !name.trim()) errors.name = 'Enter the company name.';
  if (!Object.prototype.hasOwnProperty.call(verticals, vertical)) errors.vertical = 'Choose a product.';
  if (!PLANS.includes(plan)) errors.plan = 'Choose a plan.';
  if (!/^[A-Z]{3}$/.test(currency)) errors.currency = 'Use a three letter code, such as BDT.';
  if (typeof ownerName !== 'string' || !ownerName.trim()) errors.ownerName = "Enter the owner's name.";
  if (typeof ownerEmail !== 'string' || !EMAIL.test(ownerEmail)) errors.ownerEmail = 'Enter a valid email.';
  if (Object.keys(errors).length) throw badRequest(Object.values(errors)[0], errors);
  assertStrongPassword(ownerPassword);
  const email = ownerEmail.trim().toLowerCase();
  if (store.db.users.some((u) => u.email === email && u.portal === 'workspace')) {
    throw conflict('That owner email already has an account.');
  }

  const tenant: Tenant = {
    id: newId('co'), name: name.trim(), vertical, plan, currency, status: 'active',
    contactEmail: email, createdAt: new Date().toISOString(),
  };
  store.mutate((db) => {
    db.tenants.push(tenant);
    db.roles.push(...rolesForTenant(tenant));
    db.records[tenant.id] = {};
    db.users.push({
      id: newId('usr'), name: ownerName.trim(), email, passwordHash: hashPassword(ownerPassword), portal: 'workspace',
      tenantId: tenant.id, roleId: ownerRoleId(tenant.id), status: 'active', failedLogins: 0, createdAt: new Date().toISOString(),
    });
    audit(req.auth!.user, 'created', 'company', tenant.name, null);
  });
  res.status(201).json({ tenant: tenantSummary(tenant) });
});

platformRoutes.patch('/tenants/:id', requirePermission('tenants:manage'), (req, res) => {
  const tenant = tenantFor(req);
  const { name, plan, status } = req.body ?? {};
  if (plan !== undefined && !PLANS.includes(plan)) throw badRequest('Unknown plan.');
  if (status !== undefined && !STATUSES.includes(status)) throw badRequest('Unknown status.');
  store.mutate(() => {
    if (typeof name === 'string' && name.trim()) tenant.name = name.trim();
    if (plan) tenant.plan = plan;
    if (status) tenant.status = status;
    audit(req.auth!.user, 'updated', 'company', `${tenant.name}${status ? `, ${status}` : ''}${plan ? `, ${plan} plan` : ''}`, null);
  });
  if (status === 'suspended') {
    const ids = new Set(store.db.users.filter((u) => u.tenantId === tenant.id).map((u) => u.id));
    revokeSessions((s) => ids.has(s.userId));
  }
  res.json({ tenant: tenantSummary(tenant) });
});

/** Permanent. The caller must repeat the company name. */
platformRoutes.delete('/tenants/:id', requirePermission('tenants:manage'), (req, res) => {
  const tenant = tenantFor(req);
  if (req.body?.confirm !== tenant.name) throw badRequest('Type the company name exactly to delete it.');
  const ids = new Set(store.db.users.filter((u) => u.tenantId === tenant.id).map((u) => u.id));
  store.mutate((db) => {
    db.tenants = db.tenants.filter((t) => t.id !== tenant.id);
    db.users = db.users.filter((u) => !ids.has(u.id));
    db.roles = db.roles.filter((r) => r.tenantId !== tenant.id);
    db.sessions = db.sessions.filter((s) => !ids.has(s.userId));
    delete db.records[tenant.id];
    audit(req.auth!.user, 'deleted', 'company', tenant.name, null);
  });
  res.json({ ok: true });
});

platformRoutes.get('/users', requirePermission('users:view'), (_req, res) => {
  res.json({ users: store.db.users.filter((u) => u.portal === 'workspace').map(publicUser) });
});

/** Support actions on a customer's user: disable, enable, unlock or reset password. */
platformRoutes.patch('/users/:id', requirePermission('users:manage'), (req, res) => {
  const user = store.db.users.find((u) => u.id === req.params.id && u.portal === 'workspace');
  if (!user) throw notFound('User not found.');
  const { status, password, unlock } = req.body ?? {};
  if (status !== undefined && !['active', 'disabled'].includes(status)) throw badRequest('Unknown status.');
  if (password) assertStrongPassword(password);
  store.mutate(() => {
    if (status) user.status = status;
    if (unlock || password) {
      user.lockedUntil = undefined;
      user.failedLogins = 0;
    }
    if (password) user.passwordHash = hashPassword(password);
    const what = password ? 'reset password for' : unlock ? 'unlocked' : 'updated';
    audit(req.auth!.user, what, 'user', user.email, null);
  });
  if (password || status === 'disabled') revokeSessions((s) => s.userId === user.id);
  res.json({ user: publicUser(user) });
});

platformRoutes.get('/sessions', requirePermission('users:view'), (req, res) => {
  const now = Date.now();
  res.json({
    sessions: store.db.sessions.filter((s) => s.expiresAt > now).map((s) => {
      const user = store.db.users.find((u) => u.id === s.userId)!;
      return {
        // A short public handle; the full hash stays on the server.
        id: s.id.slice(0, 16), user: publicUser(user), createdAt: s.createdAt, expiresAt: s.expiresAt,
        ip: s.ip, userAgent: s.userAgent, current: s.id === req.auth!.session.id,
      };
    }),
  });
});

platformRoutes.delete('/sessions/:id', requirePermission('users:manage'), (req, res) => {
  const session = store.db.sessions.find((s) => s.id.slice(0, 16) === req.params.id);
  if (!session) throw notFound('Session already ended.');
  if (session.id === req.auth!.session.id) throw badRequest('Use sign out to end your own session.');
  const owner = store.db.users.find((u) => u.id === session.userId);
  if (owner?.portal === 'platform' && !req.auth!.permissions.includes('*:*')) throw forbidden();
  revokeSessions((s) => s.id === session.id);
  store.mutate(() => audit(req.auth!.user, 'ended session of', 'user', owner?.email ?? '', null));
  res.json({ ok: true });
});

platformRoutes.get('/staff', requirePermission('staff:manage'), (_req, res) => {
  res.json({
    staff: store.db.users.filter((u) => u.portal === 'platform').map(publicUser),
    roles: PLATFORM_ROLES.map(({ id, name, description }) => ({ id, name, description })),
  });
});

platformRoutes.post('/staff', requirePermission('staff:manage'), (req, res) => {
  const { name, email, password, roleId } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim()) throw badRequest('Enter a name.', { name: 'Enter a name.' });
  if (typeof email !== 'string' || !EMAIL.test(email)) throw badRequest('Enter a valid email.', { email: 'Enter a valid email.' });
  if (!PLATFORM_ROLES.some((r) => r.id === roleId)) throw badRequest('Choose a role.', { roleId: 'Choose a role.' });
  assertStrongPassword(password);
  const address = email.trim().toLowerCase();
  if (store.db.users.some((u) => u.email === address && u.portal === 'platform')) throw conflict('That email is already staff.');
  const user: User = {
    id: newId('usr'), name: name.trim(), email: address, passwordHash: hashPassword(password), portal: 'platform',
    roleId, status: 'active', failedLogins: 0, createdAt: new Date().toISOString(),
  };
  store.mutate((db) => {
    db.users.push(user);
    audit(req.auth!.user, 'added', 'platform staff', address, null);
  });
  res.status(201).json({ user: publicUser(user) });
});

platformRoutes.patch('/staff/:id', requirePermission('staff:manage'), (req, res) => {
  const user = store.db.users.find((u) => u.id === req.params.id && u.portal === 'platform');
  if (!user) throw notFound('Staff member not found.');
  if (user.id === req.auth!.user.id) throw forbidden('You cannot change your own access.');
  const { roleId, status, password } = req.body ?? {};
  if (roleId !== undefined && !PLATFORM_ROLES.some((r) => r.id === roleId)) throw badRequest('Unknown role.');
  if (status !== undefined && !['active', 'disabled'].includes(status)) throw badRequest('Unknown status.');
  if (password) assertStrongPassword(password);
  store.mutate(() => {
    if (roleId) user.roleId = roleId;
    if (status) user.status = status;
    if (password) user.passwordHash = hashPassword(password);
    audit(req.auth!.user, 'updated', 'platform staff', user.email, null);
  });
  revokeSessions((s) => s.userId === user.id);
  res.json({ user: publicUser(user) });
});

platformRoutes.get('/audit', requirePermission('audit:view'), (_req, res) => {
  res.json({
    entries: store.db.audit.slice(0, 500).map((e) => ({
      ...e, tenantName: store.db.tenants.find((t) => t.id === e.tenantId)?.name ?? 'Platform',
    })),
  });
});

platformRoutes.get('/backup', requirePermission('backup:export'), (req, res) => {
  const { sessions: _sessions, users, ...rest } = store.db;
  store.mutate(() => audit(req.auth!.user, 'downloaded', 'data backup', undefined, null));
  res.setHeader('Content-Disposition', `attachment; filename="backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json({ ...rest, users: users.map(({ passwordHash: _hash, ...u }) => u) });
});
