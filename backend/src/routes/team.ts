import { Router, type Request } from 'express';
import { requirePermission } from '../auth/guard';
import { assertStrongPassword, hashPassword } from '../auth/passwords';
import { revokeSessions } from '../auth/sessions';
import { badRequest, conflict, forbidden, notFound } from '../core/errors';
import { newId, store } from '../core/store';
import type { Role, User } from '../core/types';
import { verticals } from '../modules';
import {
  ACTIONS, WORKSPACE_PERMISSIONS, assignablePermissions, can, ownerRoleId, permissionsOf, roleName,
} from '../rbac/permissions';
import { audit } from '../services/audit';

export const teamRoutes = Router();

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Nobody can hand out, or take control of, more access than they hold. */
function covers(mine: string[], theirs: string[]) {
  if (mine.includes('*:*')) return true;
  return theirs.every((p) => (p.includes('*') ? mine.includes(p) : can(mine, p)));
}

const publicUser = (u: User) => ({
  id: u.id, name: u.name, email: u.email, phone: u.phone ?? '', roleId: u.roleId, roleName: roleName(u.roleId),
  status: u.status, lastLoginAt: u.lastLoginAt ?? null, createdAt: u.createdAt,
});

const members = (tenantId: string) => store.db.users.filter((u) => u.tenantId === tenantId);
const rolesOfTenant = (tenantId: string) => store.db.roles.filter((r) => r.tenantId === tenantId);

function roleFor(req: Request, roleId: unknown): Role {
  const role = rolesOfTenant(req.auth!.tenant!.id).find((r) => r.id === roleId);
  if (!role) throw badRequest('Choose a role.', { roleId: 'Choose a role.' });
  if (!covers(req.auth!.permissions, role.permissions)) {
    throw forbidden(`You cannot assign the ${role.name} role because it has more access than yours.`);
  }
  return role;
}

function memberFor(req: Request): User {
  const user = members(req.auth!.tenant!.id).find((u) => u.id === req.params.id);
  if (!user) throw notFound('Person not found.');
  if (!covers(req.auth!.permissions, permissionsOf(user.roleId))) {
    throw forbidden('This person has more access than you, so you cannot change them.');
  }
  return user;
}

function assertOwnerRemains(tenantId: string, leaving: User) {
  const owner = ownerRoleId(tenantId);
  if (leaving.roleId !== owner) return;
  const others = members(tenantId).some((u) => u.id !== leaving.id && u.roleId === owner && u.status === 'active');
  if (!others) throw conflict('The company needs at least one active owner.');
}

teamRoutes.get('/team/users', requirePermission('team:view'), (req, res) => {
  res.json({ users: members(req.auth!.tenant!.id).map(publicUser) });
});

teamRoutes.post('/team/users', requirePermission('team:manage'), (req, res) => {
  const { name, email, phone, password, roleId } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim()) throw badRequest('Enter a name.', { name: 'Enter a name.' });
  if (typeof email !== 'string' || !EMAIL.test(email)) throw badRequest('Enter a valid email.', { email: 'Enter a valid email.' });
  const address = email.trim().toLowerCase();
  if (store.db.users.some((u) => u.email === address && u.portal === 'workspace')) {
    throw conflict('Someone with this email already has an account.');
  }
  assertStrongPassword(password);
  const role = roleFor(req, roleId);
  const { user: actor, tenant } = req.auth!;
  const user: User = {
    id: newId('usr'), name: name.trim(), email: address, phone: String(phone ?? ''), passwordHash: hashPassword(password),
    portal: 'workspace', tenantId: tenant!.id, roleId: role.id, status: 'active', failedLogins: 0, createdAt: new Date().toISOString(),
  };
  store.mutate((db) => {
    db.users.push(user);
    audit(actor, 'added', 'team member', `${user.name} as ${role.name}`);
  });
  res.status(201).json({ user: publicUser(user) });
});

teamRoutes.patch('/team/users/:id', requirePermission('team:manage'), (req, res) => {
  const target = memberFor(req);
  const { user: actor, tenant } = req.auth!;
  const { name, phone, roleId, status, password } = req.body ?? {};
  const self = target.id === actor.id;
  if (self && ((roleId && roleId !== target.roleId) || (status && status !== target.status))) {
    throw forbidden('You cannot change your own role or status.');
  }
  const role = roleId && roleId !== target.roleId ? roleFor(req, roleId) : undefined;
  if (status && !['active', 'disabled'].includes(status)) throw badRequest('Unknown status.');
  if ((role && role.id !== ownerRoleId(tenant!.id)) || status === 'disabled') assertOwnerRemains(tenant!.id, target);
  if (password) assertStrongPassword(password);

  store.mutate(() => {
    if (typeof name === 'string' && name.trim()) target.name = name.trim();
    if (typeof phone === 'string') target.phone = phone;
    if (role) target.roleId = role.id;
    if (status) target.status = status;
    if (password) {
      target.passwordHash = hashPassword(password);
      target.lockedUntil = undefined;
    }
    audit(actor, 'updated', 'team member', `${target.name}${role ? `, now ${role.name}` : ''}${status ? `, ${status}` : ''}`);
  });
  // Access changes take effect immediately.
  if (!self && (role || status === 'disabled' || password)) revokeSessions((s) => s.userId === target.id);
  res.json({ user: publicUser(target) });
});

teamRoutes.delete('/team/users/:id', requirePermission('team:manage'), (req, res) => {
  const target = memberFor(req);
  const { user: actor, tenant } = req.auth!;
  if (target.id === actor.id) throw forbidden('You cannot remove yourself.');
  assertOwnerRemains(tenant!.id, target);
  store.mutate((db) => {
    db.users = db.users.filter((u) => u.id !== target.id);
    audit(actor, 'removed', 'team member', target.name);
  });
  revokeSessions((s) => s.userId === target.id);
  res.json({ ok: true });
});

teamRoutes.get('/team/roles', requirePermission('team:view'), (req, res) => {
  const { tenant, permissions } = req.auth!;
  const vertical = verticals[tenant!.vertical];
  res.json({
    roles: rolesOfTenant(tenant!.id).map((r) => ({
      ...r,
      members: members(tenant!.id).filter((u) => u.roleId === r.id).length,
      assignable: covers(permissions, r.permissions),
    })),
    actions: ACTIONS,
    modules: vertical.modules.map((m) => ({ key: m.key, label: m.label, group: m.group })),
    extra: WORKSPACE_PERMISSIONS,
  });
});

function roleInput(req: Request) {
  const { name, description, permissions } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim()) throw badRequest('Name the role.', { name: 'Name the role.' });
  if (!Array.isArray(permissions) || !permissions.length) throw badRequest('Give the role at least one permission.');
  const allowed = assignablePermissions(req.auth!.tenant!.vertical);
  if (permissions.some((p) => typeof p !== 'string' || !allowed.has(p))) throw badRequest('Unknown permission.');
  if (!covers(req.auth!.permissions, permissions)) throw forbidden('You cannot grant access you do not have.');
  return { name: name.trim(), description: String(description ?? '').trim(), permissions: [...new Set<string>(permissions)] };
}

function assertUniqueRole(tenantId: string, name: string, exceptId?: string) {
  if (rolesOfTenant(tenantId).some((r) => r.id !== exceptId && r.name.toLowerCase() === name.toLowerCase())) {
    throw conflict('A role with this name already exists.');
  }
}

function customRole(req: Request): Role {
  const role = rolesOfTenant(req.auth!.tenant!.id).find((r) => r.id === req.params.id);
  if (!role) throw notFound('Role not found.');
  if (role.system) throw forbidden('Built-in roles cannot be changed. Create a custom role instead.');
  if (!covers(req.auth!.permissions, role.permissions)) throw forbidden('This role has more access than yours.');
  return role;
}

teamRoutes.post('/team/roles', requirePermission('team:manage'), (req, res) => {
  const input = roleInput(req);
  const { tenant, user } = req.auth!;
  assertUniqueRole(tenant!.id, input.name);
  const role: Role = { id: `${tenant!.id}:${newId('role')}`, tenantId: tenant!.id, system: false, ...input };
  store.mutate((db) => {
    db.roles.push(role);
    audit(user, 'created', 'role', role.name);
  });
  res.status(201).json({ role });
});

teamRoutes.patch('/team/roles/:id', requirePermission('team:manage'), (req, res) => {
  const role = customRole(req);
  const input = roleInput(req);
  const { tenant, user } = req.auth!;
  if (user.roleId === role.id) throw forbidden('You cannot edit your own role.');
  assertUniqueRole(tenant!.id, input.name, role.id);
  store.mutate(() => {
    Object.assign(role, input);
    audit(user, 'updated', 'role', role.name);
  });
  res.json({ role });
});

teamRoutes.delete('/team/roles/:id', requirePermission('team:manage'), (req, res) => {
  const role = customRole(req);
  if (members(req.auth!.tenant!.id).some((u) => u.roleId === role.id)) {
    throw conflict('Move people to another role before deleting this one.');
  }
  store.mutate((db) => {
    db.roles = db.roles.filter((r) => r.id !== role.id);
    audit(req.auth!.user, 'deleted', 'role', role.name);
  });
  res.json({ ok: true });
});

teamRoutes.get('/audit', requirePermission('audit:view'), (req, res) => {
  res.json({ entries: store.db.audit.filter((e) => e.tenantId === req.auth!.tenant!.id).slice(0, 300) });
});

teamRoutes.get('/settings', (req, res) => {
  res.json({ tenant: req.auth!.tenant });
});

teamRoutes.patch('/settings', requirePermission('settings:manage'), (req, res) => {
  const tenant = req.auth!.tenant!;
  const { name, address, contactEmail, currency } = req.body ?? {};
  if (name !== undefined && (typeof name !== 'string' || !name.trim())) throw badRequest('Enter the company name.');
  if (currency !== undefined && !/^[A-Z]{3}$/.test(currency)) throw badRequest('Use a three letter currency code, such as BDT.');
  if (contactEmail && !EMAIL.test(contactEmail)) throw badRequest('Enter a valid contact email.');
  store.mutate(() => {
    if (name) tenant.name = name.trim();
    if (address !== undefined) tenant.address = String(address);
    if (contactEmail !== undefined) tenant.contactEmail = String(contactEmail);
    if (currency) tenant.currency = currency;
    audit(req.auth!.user, 'updated', 'company settings');
  });
  res.json({ tenant });
});
