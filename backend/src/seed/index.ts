/**
 * Demo data. Every transaction goes through the same createRow() the API uses,
 * so the seeded business obeys all stock and workflow rules.
 */
import { config } from '../config';
import { assertStrongPassword, hashPassword } from '../auth/passwords';
import { newId, store } from '../core/store';
import type { Tenant, User, Vertical } from '../core/types';
import { findModule } from '../modules';
import { ownerRoleId, rolesForTenant } from '../rbac/permissions';
import { createRow } from '../services/records';
import { seedSteel } from './steel';
import { seedGarments } from './garments';
import { seedRetail } from './retail';

export type Add = (module: string, data: Record<string, unknown>) => Record<string, any>;

export const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString().slice(0, 10);

function addUser(name: string, email: string, password: string, roleId: string, tenantId?: string) {
  const user: User = {
    id: newId('usr'), name, email, passwordHash: hashPassword(password), roleId, tenantId,
    portal: tenantId ? 'workspace' : 'platform', status: 'active', failedLogins: 0, createdAt: new Date().toISOString(),
  };
  store.db.users.push(user);
}

function addTenant(id: string, name: string, vertical: Vertical, plan: Tenant['plan'], status: Tenant['status'] = 'active', currency = 'BDT') {
  const tenant: Tenant = { id, name, vertical, plan, status, currency, createdAt: new Date(Date.now() - 120 * 86_400_000).toISOString() };
  store.db.tenants.push(tenant);
  store.db.roles.push(...rolesForTenant(tenant));
  store.db.records[id] = {};
  return tenant;
}

const adder = (tenant: Tenant, by: string): Add => (module, data) => {
  try {
    return createRow(tenant, findModule(tenant.vertical, module)!, data, by);
  } catch (err) {
    throw new Error(`Seeding ${tenant.id}/${module} ${JSON.stringify(data)}: ${(err as Error).message}`);
  }
};

export function seed() {
  if (!config.seedDemo && (!config.adminEmail || !config.adminPassword)) {
    // Checked before anything is erased or written.
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD to create the first platform administrator.');
  }
  // Your own administrator login. It also replaces the demo staff accounts, so
  // a public showcase can list the company logins without exposing the platform.
  const ownAdmin = !!(config.adminEmail && config.adminPassword);
  if (ownAdmin) assertStrongPassword(config.adminPassword);
  store.replace(store.empty());

  if (ownAdmin) {
    addUser('Administrator', config.adminEmail.toLowerCase(), config.adminPassword, 'platform-super-admin');
  } else {
    addUser('System Administrator', 'admin@softlligence.com', 'admin123', 'platform-super-admin');
    addUser('Nadia Karim', 'support@softlligence.com', 'support123', 'platform-support');
  }
  if (!config.seedDemo) {
    store.save();
    return;
  }

  const steel = addTenant('steelmill', 'Acme Steel Mill', 'steel', 'Enterprise');
  addUser('James Sterling', 'manager@steel.com', 'steel123', ownerRoleId(steel.id), steel.id);
  addUser('Rafiq Hasan', 'plant@steel.com', 'demo1234', 'steelmill:plant-manager', steel.id);
  addUser('Kabir Ahmed', 'operator@steel.com', 'demo1234', 'steelmill:production-operator', steel.id);
  addUser('Farhana Islam', 'accounts@steel.com', 'demo1234', 'steelmill:accountant', steel.id);

  const apparel = addTenant('acme', 'Acme Garments', 'garments', 'Enterprise', 'active', 'USD');
  addUser('Sarah Jenkins', 'manager@acme.com', 'manager123', ownerRoleId(apparel.id), apparel.id);
  addUser('Tanvir Alam', 'merch@acme.com', 'demo1234', 'acme:merchandiser', apparel.id);
  addUser('Shirin Akter', 'supervisor@acme.com', 'demo1234', 'acme:line-supervisor', apparel.id);

  const shop = addTenant('localbiz', 'Apex Local Business', 'retail', 'Growth');
  addUser('Claire Adams', 'manager@local.com', 'local123', ownerRoleId(shop.id), shop.id);
  addUser('Imran Hossain', 'cashier@local.com', 'demo1234', 'localbiz:cashier', shop.id);
  addUser('Mitu Rahman', 'stock@local.com', 'demo1234', 'localbiz:stock-keeper', shop.id);

  const suspended = addTenant('globalalloys', 'Global Alloys LLC', 'steel', 'Starter', 'suspended');
  addUser('Omar Faruk', 'owner@globalalloys.com', 'demo1234', ownerRoleId(suspended.id), suspended.id);

  seedSteel(adder(steel, 'James Sterling'));
  seedGarments(adder(apparel, 'Sarah Jenkins'));
  seedRetail(adder(shop, 'Claire Adams'));
  store.save();
}
