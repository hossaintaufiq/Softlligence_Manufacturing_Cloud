import type { Role, Tenant, Vertical } from '../core/types';
import { verticals } from '../modules';
import { store } from '../core/store';

export const ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'export'] as const;
export type Action = (typeof ACTIONS)[number];

/** Permissions that are not tied to a module. */
export const WORKSPACE_PERMISSIONS = [
  { key: 'finance:view', label: 'See revenue, profit and cash reports' },
  { key: 'team:view', label: 'See team members and their roles' },
  { key: 'team:manage', label: 'Invite people, assign roles and edit roles' },
  { key: 'audit:view', label: 'See the activity log' },
  { key: 'settings:manage', label: 'Change company settings' },
];

export const PLATFORM_PERMISSIONS = [
  { key: 'tenants:view', label: 'See companies' },
  { key: 'tenants:manage', label: 'Create, edit and suspend companies' },
  { key: 'users:view', label: 'See all users' },
  { key: 'users:manage', label: 'Reset passwords, disable users, end sessions' },
  { key: 'staff:manage', label: 'Manage platform staff' },
  { key: 'audit:view', label: 'See the platform audit log' },
  { key: 'backup:export', label: 'Download a data backup' },
];

export const PLATFORM_ROLES: Role[] = [
  { id: 'platform-super-admin', tenantId: null, name: 'Super admin', system: true,
    description: 'Full control of the platform.', permissions: ['*:*'] },
  { id: 'platform-support', tenantId: null, name: 'Support engineer', system: true,
    description: 'Helps customers: can see companies and reset user access.', permissions: ['tenants:view', 'users:view', 'users:manage', 'audit:view'] },
  { id: 'platform-viewer', tenantId: null, name: 'Platform viewer', system: true,
    description: 'Read-only oversight.', permissions: ['tenants:view', 'users:view', 'audit:view'] },
];

/** Company-level areas. A module wildcard such as "*:view" does not reach them. */
const RESERVED = new Set(['finance', 'team', 'audit', 'settings']);

/** A grant matches when module and action are equal or wildcarded. "*:*" is everything. */
export function can(permissions: string[], permission: string): boolean {
  const [module, action] = permission.split(':');
  return permissions.some((p) => {
    if (p === '*:*') return true;
    const [m, a] = p.split(':');
    const moduleMatches = m === module || (m === '*' && !RESERVED.has(module));
    return moduleMatches && (a === '*' || a === action);
  });
}

/** Built-in roles for a new company: Owner, the vertical's job roles, and Auditor. */
export function rolesForTenant(tenant: Pick<Tenant, 'id' | 'vertical'>): Role[] {
  const make = (slug: string, name: string, description: string, permissions: string[]): Role => ({
    id: `${tenant.id}:${slug}`, tenantId: tenant.id, name, description, system: true, permissions,
  });
  return [
    make('owner', 'Owner', 'Full control of the company workspace, including people and roles.', ['*:*']),
    ...verticals[tenant.vertical].roles.map((r) => make(r.slug, r.name, r.description, [...new Set(r.permissions)])),
    make('auditor', 'Auditor', 'Read and export everything. Cannot change anything.',
      ['*:view', '*:export', 'finance:view', 'team:view', 'audit:view']),
  ];
}

export const ownerRoleId = (tenantId: string) => `${tenantId}:owner`;

export function permissionsOf(roleId: string): string[] {
  const role = PLATFORM_ROLES.find((r) => r.id === roleId) ?? store.db.roles.find((r) => r.id === roleId);
  return role?.permissions ?? [];
}

export function roleName(roleId: string): string {
  const role = PLATFORM_ROLES.find((r) => r.id === roleId) ?? store.db.roles.find((r) => r.id === roleId);
  return role?.name ?? 'No role';
}

/** Every permission a custom role may be given in this vertical. */
export function assignablePermissions(vertical: Vertical): Set<string> {
  return new Set([
    ...verticals[vertical].modules.flatMap((m) => ACTIONS.map((a) => `${m.key}:${a}`)),
    ...WORKSPACE_PERMISSIONS.map((p) => p.key),
  ]);
}
