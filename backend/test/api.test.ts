import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Server } from 'http';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'smc-test-'));
process.env.DATA_FILE = path.join(dir, 'db.json');
process.env.SEED_DEMO = 'true';
process.env.LOGIN_RATE_LIMIT = '1000';

let server: Server;
let base = '';
let store: typeof import('../src/core/store')['store'];

before(async () => {
  const { createApp } = await import('../src/app');
  const { seed } = await import('../src/seed');
  ({ store } = await import('../src/core/store'));
  seed();
  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
});

after(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

interface Reply { status: number; body: any; cookie: string }

async function call(method: string, url: string, cookie = '', body?: unknown, headers: Record<string, string> = {}): Promise<Reply> {
  const res = await fetch(base + url, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  return {
    status: res.status,
    body: await res.json().catch(() => null),
    cookie: (res.headers.get('set-cookie') ?? '').split(/,(?=\s*smc_)/).map((c) => c.split(';')[0].trim())
      .filter((c) => !c.endsWith('=')).join('; '),
  };
}

const cache = new Map<string, string>();
async function signIn(email: string, password: string, portal = 'workspace') {
  const key = `${portal}:${email}`;
  if (!cache.has(key)) {
    const reply = await call('POST', '/auth/login', '', { email, password, portal });
    assert.equal(reply.status, 200, `sign in ${email}: ${JSON.stringify(reply.body)}`);
    cache.set(key, reply.cookie);
  }
  return cache.get(key)!;
}

const steelOwner = () => signIn('manager@steel.com', 'steel123');
const operator = () => signIn('operator@steel.com', 'demo1234');
const shopOwner = () => signIn('manager@local.com', 'local123');
const cashier = () => signIn('cashier@local.com', 'demo1234');
const admin = () => signIn('admin@softlligence.com', 'admin123', 'platform');

describe('sessions', () => {
  test('sign in sets an httpOnly cookie that expires after 30 minutes', async () => {
    const res = await fetch(`${base}/auth/login`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'plant@steel.com', password: 'demo1234' }),
    });
    const cookie = res.headers.get('set-cookie')!;
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /Max-Age=1800/);
    const body = (await res.json()) as { expiresAt: number; serverTime: number };
    assert.ok(Math.abs(body.expiresAt - body.serverTime - 30 * 60_000) < 5000);
  });

  test('an expired session is rejected', async () => {
    const reply = await call('POST', '/auth/login', '', { email: 'accounts@steel.com', password: 'demo1234' });
    const userId = reply.body.user.id;
    assert.equal((await call('GET', '/workspace/meta', reply.cookie)).status, 200);
    for (const s of store.db.sessions) if (s.userId === userId) s.expiresAt = Date.now() - 1;
    assert.equal((await call('GET', '/workspace/meta', reply.cookie)).status, 401);
  });

  test('signing out ends the session on the server', async () => {
    const reply = await call('POST', '/auth/login', '', { email: 'stock@local.com', password: 'demo1234' });
    await call('POST', '/auth/logout', reply.cookie, { portal: 'workspace' });
    assert.equal((await call('GET', '/workspace/meta', reply.cookie)).status, 401);
  });

  test('passwords are stored hashed', () => {
    assert.ok(store.db.users.every((u) => u.passwordHash.startsWith('$2')));
  });

  test('repeated wrong passwords lock the account', async () => {
    for (let i = 0; i < 5; i++) {
      assert.equal((await call('POST', '/auth/login', '', { email: 'merch@acme.com', password: 'nope' })).status, 401);
    }
    assert.equal((await call('POST', '/auth/login', '', { email: 'merch@acme.com', password: 'demo1234' })).status, 429);
  });

  test('suspended companies cannot sign in', async () => {
    const reply = await call('POST', '/auth/login', '', { email: 'owner@globalalloys.com', password: 'demo1234' });
    assert.equal(reply.status, 401);
  });
});

describe('access control', () => {
  test('nothing is readable without a session', async () => {
    for (const url of ['/workspace/meta', '/workspace/records/heats', '/platform/tenants', '/platform/backup']) {
      assert.equal((await call('GET', url)).status, 401, url);
    }
  });

  test('a workspace session cannot reach the platform console', async () => {
    assert.equal((await call('GET', '/platform/tenants', await steelOwner())).status, 401);
  });

  test('an operator sees only their modules and cannot read finance', async () => {
    const cookie = await operator();
    const meta = await call('GET', '/workspace/meta', cookie);
    const keys = meta.body.modules.map((m: any) => m.key);
    assert.ok(keys.includes('heats'));
    assert.ok(!keys.includes('invoices'));
    assert.equal((await call('GET', '/workspace/records/invoices', cookie)).status, 403);
    assert.equal((await call('GET', '/workspace/finance', cookie)).status, 403);
    assert.equal((await call('GET', '/workspace/team/users', cookie)).status, 403);
  });

  test('a view wildcard does not open team or finance', async () => {
    const cookie = await signIn('plant@steel.com', 'demo1234');
    assert.equal((await call('GET', '/workspace/records/invoices', cookie)).status, 200);
    assert.equal((await call('GET', '/workspace/finance', cookie)).status, 403);
    assert.equal((await call('GET', '/workspace/team/users', cookie)).status, 403);
  });

  test('approval needs the approve permission', async () => {
    const cookie = await cashier();
    const rows = (await call('GET', '/workspace/records/returns', await shopOwner())).body.rows;
    const attempt = await call('PATCH', `/workspace/records/returns/${rows[0].id}`, cookie, { status: 'Approved' });
    assert.equal(attempt.status, 403);
    const approved = await call('PATCH', `/workspace/records/returns/${rows[0].id}`, await shopOwner(), { status: 'Approved' });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
  });

  test('one company cannot read or change another company data', async () => {
    const heat = (await call('GET', '/workspace/records/heats', await steelOwner())).body.rows[0];
    const shop = await shopOwner();
    assert.equal((await call('GET', '/workspace/records/heats', shop)).status, 404);
    const expense = (await call('GET', '/workspace/records/expenses', await steelOwner())).body.rows[0];
    assert.equal((await call('DELETE', `/workspace/records/expenses/${expense.id}`, shop)).status, 404);
    assert.ok(heat.id);
  });

  test('cross-site writes are rejected', async () => {
    const reply = await call('POST', '/auth/logout', await steelOwner(), { portal: 'workspace' }, { origin: 'https://evil.example' });
    assert.equal(reply.status, 403);
  });
});

describe('team management', () => {
  test('an owner can add a manager and the manager gets that role', async () => {
    const cookie = await steelOwner();
    const created = await call('POST', '/workspace/team/users', cookie, {
      name: 'New Manager', email: 'new.manager@steel.com', password: 'welcome123', roleId: 'steelmill:sales-manager',
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const session = await signIn('new.manager@steel.com', 'welcome123');
    assert.equal((await call('GET', '/workspace/records/sales_orders', session)).status, 200);
    assert.equal((await call('GET', '/workspace/records/heats', session)).status, 403);
  });

  test('a custom role with team access cannot escalate itself', async () => {
    const owner = await steelOwner();
    const role = await call('POST', '/workspace/team/roles', owner, {
      name: 'People admin', permissions: ['team:view', 'team:manage', 'employees:view'],
    });
    assert.equal(role.status, 201, JSON.stringify(role.body));
    await call('POST', '/workspace/team/users', owner, {
      name: 'Hr Admin', email: 'hradmin@steel.com', password: 'welcome123', roleId: role.body.role.id,
    });
    const cookie = await signIn('hradmin@steel.com', 'welcome123');
    const escalate = await call('POST', '/workspace/team/users', cookie, {
      name: 'Sneaky', email: 'sneaky@steel.com', password: 'welcome123', roleId: 'steelmill:owner',
    });
    assert.equal(escalate.status, 403);
    const widen = await call('POST', '/workspace/team/roles', cookie, { name: 'Wide', permissions: ['invoices:delete'] });
    assert.equal(widen.status, 403);
  });

  test('the last owner cannot be removed or disabled', async () => {
    const cookie = await steelOwner();
    const users = (await call('GET', '/workspace/team/users', cookie)).body.users;
    const me = users.find((u: any) => u.email === 'manager@steel.com');
    assert.equal((await call('DELETE', `/workspace/team/users/${me.id}`, cookie)).status, 403);
  });
});

describe('business rules', () => {
  test('computed values come from the server', async () => {
    const reply = await call('POST', '/workspace/records/weighbridge', await steelOwner(), {
      date: '2026-01-05', direction: 'Inward', vehicle_no: 'T-1', party: 'X', gross_kg: 20000, tare_kg: 8000, net_kg: 999999,
    });
    assert.equal(reply.status, 201, JSON.stringify(reply.body));
    assert.equal(reply.body.row.net_kg, 12000);
  });

  test('a heat cannot melt more scrap than the yard holds', async () => {
    const reply = await call('POST', '/workspace/records/heats', await steelOwner(), {
      date: '2026-01-05', furnace: 'Furnace 1', shift: 'A', scrap_kg: 99_000_000, liquid_kg: 1, power_kwh: 1, tap_temp_c: 1550,
    });
    assert.equal(reply.status, 400);
    assert.ok(reply.body.fields.scrap_kg);
  });

  test('a sale reduces stock and cannot oversell', async () => {
    const cookie = await shopOwner();
    const products = (await call('GET', '/workspace/records/products', cookie)).body.rows;
    const product = products.find((p: any) => p.on_hand > 2);
    const sale = await call('POST', '/workspace/records/sales', cookie, {
      date: '2026-01-05', items: [{ sku: product.sku, qty: 2, price: 0.01 }],
    });
    assert.equal(sale.status, 201, JSON.stringify(sale.body));
    assert.equal(sale.body.row.amount, product.price * 2, 'price is taken from the catalogue');
    const after = (await call('GET', `/workspace/records/products/${product.id}`, cookie)).body.row;
    assert.equal(after.on_hand, product.on_hand - 2);
    const over = await call('POST', '/workspace/records/sales', cookie, {
      date: '2026-01-05', items: [{ sku: product.sku, qty: 100000 }],
    });
    assert.equal(over.status, 400);
  });

  test('editing an old sale keeps the price that was charged', async () => {
    const cookie = await shopOwner();
    const product = (await call('GET', '/workspace/records/products', cookie)).body.rows.find((p: any) => p.on_hand > 3);
    const sale = (await call('POST', '/workspace/records/sales', cookie, { date: '2026-01-06', items: [{ sku: product.sku, qty: 1 }] })).body.row;
    await call('PATCH', `/workspace/records/products/${product.id}`, cookie, { price: product.price + 500 });
    const edited = await call('PATCH', `/workspace/records/sales/${sale.id}`, cookie, { customer: 'Renamed' });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    assert.equal(edited.body.row.amount, sale.amount);
  });

  test('deleting consumed stock is refused and changes nothing', async () => {
    const cookie = await steelOwner();
    const receipts = (await call('GET', '/workspace/records/scrap_receipts', cookie)).body.rows;
    let refused = 0;
    // Deleting receipts one by one must stop before the yard goes negative.
    for (const receipt of receipts) {
      const reply = await call('DELETE', `/workspace/records/scrap_receipts/${receipt.id}`, cookie);
      if (reply.status === 409) { refused++; break; }
    }
    assert.equal(refused, 1);
    const left = (await call('GET', '/workspace/records/scrap_receipts', cookie)).body.rows;
    const heats = (await call('GET', '/workspace/records/heats', cookie)).body.rows;
    const sum = (rows: any[], key: string) => rows.reduce((a, r) => a + r[key], 0);
    assert.ok(sum(left, 'net_kg') >= sum(heats, 'scrap_kg'));
  });

  test('an edit cannot ship more than was packed', async () => {
    const cookie = await signIn('manager@acme.com', 'manager123');
    const shipment = (await call('GET', '/workspace/records/shipments', cookie)).body.rows[0];
    const reply = await call('PATCH', `/workspace/records/shipments/${shipment.id}`, cookie, { quantity: 10_000_000 });
    assert.equal(reply.status, 400);
  });

  test('records that others depend on cannot be deleted', async () => {
    const cookie = await steelOwner();
    const heat = (await call('GET', '/workspace/records/heats', cookie)).body.rows[3];
    assert.equal((await call('DELETE', `/workspace/records/heats/${heat.id}`, cookie)).status, 409);
  });

  test('a failed import saves nothing', async () => {
    const cookie = await steelOwner();
    const count = async () => (await call('GET', '/workspace/records/suppliers', cookie)).body.rows.length;
    const start = await count();
    const reply = await call('POST', '/workspace/records/suppliers/import', cookie, { rows: [{ name: 'Fresh One' }, { name: '' }] });
    assert.equal(reply.status, 400);
    assert.equal(await count(), start);
  });

  test('a heat can be traced to its casting and lab test', async () => {
    const cookie = await steelOwner();
    const heat = (await call('GET', '/workspace/records/heats', cookie)).body.rows[2];
    const detail = await call('GET', `/workspace/records/heats/${heat.id}`, cookie);
    const modules = detail.body.trace.map((g: any) => g.module);
    assert.ok(modules.includes('billets') && modules.includes('quality'), modules.join());
  });

  test('every seeded role can load a dashboard', async () => {
    for (const cookie of [await steelOwner(), await operator(), await shopOwner(), await cashier(),
      await signIn('manager@acme.com', 'manager123'), await signIn('supervisor@acme.com', 'demo1234')]) {
      assert.equal((await call('GET', '/workspace/dashboard', cookie)).status, 200);
    }
  });
});

describe('platform console', () => {
  test('creating a company gives its owner a working workspace', async () => {
    const cookie = await admin();
    const created = await call('POST', '/platform/tenants', cookie, {
      name: 'New Mill', vertical: 'steel', plan: 'Starter', ownerName: 'Owner', ownerEmail: 'owner@newmill.com', ownerPassword: 'welcome123',
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const owner = await signIn('owner@newmill.com', 'welcome123');
    const rows = await call('GET', '/workspace/records/heats', owner);
    assert.deepEqual(rows.body.rows, []);

    await call('PATCH', `/platform/tenants/${created.body.tenant.id}`, cookie, { status: 'suspended' });
    assert.equal((await call('GET', '/workspace/meta', owner)).status, 401);
  });

  test('support staff cannot create companies', async () => {
    const cookie = await signIn('support@softlligence.com', 'support123', 'platform');
    assert.equal((await call('GET', '/platform/tenants', cookie)).status, 200);
    assert.equal((await call('POST', '/platform/tenants', cookie, { name: 'x' })).status, 403);
  });

  test('backups never contain password hashes', async () => {
    const reply = await call('GET', '/platform/backup', await admin());
    assert.ok(!JSON.stringify(reply.body).includes('passwordHash'));
  });
});
