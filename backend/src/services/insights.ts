import type { Row, Tenant, Vertical } from '../core/types';
import { verticals } from '../modules';
import { findModule } from '../modules';
import { can } from '../rbac/permissions';
import { listRows, present, referencesTo, rowsOf } from './records';
import { n, round, today } from '../modules/fields';

export type Unit = 'money' | 'kg' | 'pcs' | 'count' | 'pct';
interface Kpi { label: string; value: number; unit: Unit; module: string; hint?: string; finance?: boolean }
interface Stage { label: string; module: string; value: number; unit: Unit; note: string; attention?: boolean }
interface Alert { level: 'warning' | 'critical'; text: string; module: string }
interface Series { name: string; module: string; points: { date: string; value: number }[] }

export interface Dashboard {
  kpis: Kpi[];
  flow: Stage[];
  trend: { title: string; unit: Unit; series: Series[] };
  breakdown: { title: string; unit: Unit; module: string; items: { label: string; value: number }[] };
  alerts: Alert[];
}

const sum = (rows: Row[], field: string) => round(rows.reduce((a, r) => a + n(r[field]), 0));

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function daysAgo(days: number) {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

function daily(rows: Row[], field: string, days = 14) {
  return Array.from({ length: days }, (_, i) => {
    const date = daysAgo(days - 1 - i);
    return { date, value: sum(rows.filter((r) => r.date === date), field) };
  });
}

function grouped(rows: Row[], by: string, field: string) {
  const totals = new Map<string, number>();
  for (const r of rows) totals.set(r[by], (totals.get(r[by]) ?? 0) + n(r[field]));
  return [...totals].map(([label, value]) => ({ label, value: round(value) })).sort((a, b) => b.value - a.value).slice(0, 7);
}

function build(tenant: Tenant): Dashboard {
  const all = (key: string) => {
    const module = findModule(tenant.vertical, key)!;
    return listRows(tenant.id, module);
  };
  const recent = (rows: Row[], days = 30) => rows.filter((r) => r.date >= daysAgo(days - 1));
  const invoices = all('invoices');
  const receivable = sum(invoices.filter((i) => i.status === 'Issued'), 'balance');
  const overdue = invoices.filter((i) => i.payment_status === 'Overdue');
  const pendingExpenses = all('expenses').filter((e) => e.status === 'Pending');
  const alerts: Alert[] = [];
  if (overdue.length) alerts.push({ level: 'critical', text: count(overdue.length, 'invoice is past due', 'invoices are past due'), module: 'invoices' });
  if (pendingExpenses.length) alerts.push({ level: 'warning', text: count(pendingExpenses.length, 'expense is waiting for approval', 'expenses are waiting for approval'), module: 'expenses' });

  const receivableKpi: Kpi = { label: 'Receivables', value: receivable, unit: 'money', module: 'invoices', hint: 'Unpaid customer invoices', finance: true };

  if (tenant.vertical === 'steel') {
    const receipts = all('scrap_receipts'), heats = all('heats'), billets = all('billets'), rolling = all('rolling');
    const orders = all('sales_orders'), dispatches = all('dispatches'), tests = all('quality'), downtime = all('downtime');
    const scrapStock = sum(receipts, 'net_kg') - sum(heats, 'scrap_kg');
    const billetStock = sum(billets, 'output_kg') - sum(rolling, 'billet_kg');
    const rodStock = sum(rolling, 'rod_kg') - sum(dispatches, 'quantity_kg');
    const open = orders.filter((o) => o.status === 'Confirmed');
    const toShip = open.reduce((a, o) => a + Math.max(n(o.quantity_kg) - n(o.dispatched_kg), 0), 0);
    const rejected = recent(tests).filter((t) => t.result === 'Rejected');
    const openStops = downtime.filter((d) => d.status === 'Open');
    if (rejected.length) alerts.push({ level: 'critical', text: count(rejected.length, 'heat failed lab tests in the last 30 days', 'heats failed lab tests in the last 30 days'), module: 'quality' });
    if (openStops.length) alerts.push({ level: 'warning', text: count(openStops.length, 'stoppage is still open', 'stoppages are still open'), module: 'downtime' });
    if (scrapStock < 50_000) alerts.push({ level: 'warning', text: 'Scrap yard is below 50 t', module: 'purchase_orders' });
    const charged = sum(recent(heats), 'scrap_kg');
    return {
      kpis: [
        { label: 'Rebar rolled, 30 days', value: sum(recent(rolling), 'rod_kg'), unit: 'kg', module: 'rolling' },
        { label: 'Melt yield, 30 days', value: charged ? round((sum(recent(heats), 'liquid_kg') / charged) * 100, 1) : 0, unit: 'pct', module: 'heats' },
        { label: 'Sales, 30 days', value: sum(recent(invoices).filter((i) => i.status === 'Issued'), 'amount'), unit: 'money', module: 'invoices', finance: true },
        receivableKpi,
      ],
      flow: [
        { label: 'Scrap yard', module: 'scrap_receipts', value: scrapStock, unit: 'kg', note: 'in stock', attention: scrapStock < 50_000 },
        { label: 'Melting', module: 'heats', value: sum(recent(heats, 7), 'liquid_kg'), unit: 'kg', note: 'melted this week' },
        { label: 'Billets', module: 'billets', value: billetStock, unit: 'kg', note: 'waiting to roll' },
        { label: 'Rolling', module: 'rolling', value: sum(recent(rolling, 7), 'rod_kg'), unit: 'kg', note: 'rolled this week' },
        { label: 'Quality', module: 'quality', value: tests.filter((t) => t.result === 'Pending').length, unit: 'count', note: 'tests pending', attention: rejected.length > 0 },
        { label: 'Finished stock', module: 'rolling', value: rodStock, unit: 'kg', note: 'ready to sell' },
        { label: 'Orders', module: 'sales_orders', value: toShip, unit: 'kg', note: 'still to ship' },
        { label: 'Collection', module: 'invoices', value: overdue.length, unit: 'count', note: 'invoices overdue', attention: overdue.length > 0 },
      ],
      trend: { title: 'Daily output, last 14 days', unit: 'kg', series: [
        { name: 'Liquid steel', module: 'heats', points: daily(heats, 'liquid_kg') },
        { name: 'Rebar', module: 'rolling', points: daily(rolling, 'rod_kg') },
      ] },
      breakdown: { title: 'Rebar rolled by size, 30 days', unit: 'kg', module: 'rolling', items: grouped(recent(rolling), 'rod_size', 'rod_kg') },
      alerts,
    };
  }

  if (tenant.vertical === 'garments') {
    const orders = all('orders'), cutting = all('cutting'), sewing = all('sewing'), packing = all('finishing');
    const shipments = all('shipments'), materials = all('materials'), inspections = all('inspections');
    const live = orders.filter((o) => o.status === 'Confirmed' || o.status === 'In production');
    const low = materials.filter((m) => m.stock_state === 'Reorder');
    const late = live.filter((o) => o.ship_date < today());
    if (late.length) alerts.push({ level: 'critical', text: count(late.length, 'order is past its ship date', 'orders are past their ship date'), module: 'orders' });
    if (low.length) alerts.push({ level: 'warning', text: count(low.length, 'material is at reorder level', 'materials are at reorder level'), module: 'materials' });
    const checked = sum(recent(inspections), 'checked');
    const sewn30 = recent(sewing);
    return {
      kpis: [
        { label: 'Open order value', value: sum(live, 'amount'), unit: 'money', module: 'orders', finance: true },
        { label: 'Pieces sewn, 30 days', value: sum(sewn30, 'quantity'), unit: 'pcs', module: 'sewing' },
        { label: 'Line efficiency, 30 days', value: sewn30.length ? round(sum(sewn30, 'efficiency_pct') / sewn30.length, 1) : 0, unit: 'pct', module: 'sewing' },
        { label: 'Defect rate, 30 days', value: checked ? round((sum(recent(inspections), 'defects') / checked) * 100, 2) : 0, unit: 'pct', module: 'inspections' },
        receivableKpi,
      ],
      flow: [
        { label: 'Orders', module: 'orders', value: live.length, unit: 'count', note: 'open orders', attention: late.length > 0 },
        { label: 'Materials', module: 'materials', value: low.length, unit: 'count', note: 'to reorder', attention: low.length > 0 },
        { label: 'Cutting', module: 'cutting', value: sum(recent(cutting, 7), 'quantity'), unit: 'pcs', note: 'cut this week' },
        { label: 'Sewing', module: 'sewing', value: sum(cutting, 'quantity') - sum(sewing, 'quantity'), unit: 'pcs', note: 'waiting to sew' },
        { label: 'Packing', module: 'finishing', value: sum(sewing, 'quantity') - sum(packing, 'quantity'), unit: 'pcs', note: 'waiting to pack' },
        { label: 'Quality', module: 'inspections', value: inspections.filter((i) => i.result === 'Pending').length, unit: 'count', note: 'inspections pending' },
        { label: 'Shipping', module: 'shipments', value: sum(packing, 'quantity') - sum(shipments, 'quantity'), unit: 'pcs', note: 'packed, not shipped' },
        { label: 'Collection', module: 'invoices', value: overdue.length, unit: 'count', note: 'invoices overdue', attention: overdue.length > 0 },
      ],
      trend: { title: 'Daily output, last 14 days', unit: 'pcs', series: [
        { name: 'Sewn', module: 'sewing', points: daily(sewing, 'quantity') },
        { name: 'Packed', module: 'finishing', points: daily(packing, 'quantity') },
      ] },
      breakdown: { title: 'Open order quantity by buyer', unit: 'pcs', module: 'orders', items: grouped(live, 'customer', 'quantity') },
      alerts,
    };
  }

  const sales = all('sales').filter((s) => s.status !== 'Refunded');
  const products = all('products'), purchases = all('purchases'), deliveries = all('deliveries');
  const returns = all('returns'), reviews = all('reviews');
  const low = products.filter((p) => p.stock_state !== 'Sufficient');
  const waiting = returns.filter((r) => r.status === 'Requested');
  if (low.length) alerts.push({ level: 'critical', text: count(low.length, 'product is low or out of stock', 'products are low or out of stock'), module: 'products' });
  if (waiting.length) alerts.push({ level: 'warning', text: count(waiting.length, 'return needs a decision', 'returns need a decision'), module: 'returns' });
  const month = recent(sales);
  const categoryOf = new Map(products.map((p) => [p.sku, p.category]));
  const lines = month.flatMap((s) => (s.items as { sku: string; qty: number; price: number }[]).map((l) => ({
    id: '', createdAt: '', createdBy: '', category: categoryOf.get(l.sku) ?? 'Other', value: l.qty * l.price,
  })));
  return {
    kpis: [
      { label: 'Sales today', value: sum(sales.filter((s) => s.date === today()), 'amount'), unit: 'money', module: 'sales' },
      { label: 'Sales, 30 days', value: sum(month, 'amount'), unit: 'money', module: 'sales' },
      { label: 'Gross profit, 30 days', value: round(sum(month, 'amount') - sum(month, 'cost')), unit: 'money', module: 'sales', finance: true },
      { label: 'Stock value at cost', value: round(products.reduce((a, p) => a + Math.max(n(p.on_hand), 0) * n(p.cost), 0)), unit: 'money', module: 'products' },
      receivableKpi,
    ],
    flow: [
      { label: 'Purchasing', module: 'purchases', value: purchases.filter((p) => p.status === 'Ordered').length, unit: 'count', note: 'orders on the way' },
      { label: 'Stock', module: 'products', value: low.length, unit: 'count', note: 'products low', attention: low.length > 0 },
      { label: 'Selling', module: 'sales', value: sales.filter((s) => s.date >= daysAgo(6)).length, unit: 'count', note: 'sales this week' },
      { label: 'Delivery', module: 'deliveries', value: deliveries.filter((d) => d.status === 'Packing' || d.status === 'On the way').length, unit: 'count', note: 'in progress' },
      { label: 'Returns', module: 'returns', value: waiting.length, unit: 'count', note: 'to review', attention: waiting.length > 0 },
      { label: 'Feedback', module: 'reviews', value: reviews.filter((r) => r.status === 'New').length, unit: 'count', note: 'reviews to answer' },
      { label: 'Collection', module: 'invoices', value: overdue.length, unit: 'count', note: 'invoices overdue', attention: overdue.length > 0 },
    ],
    trend: { title: 'Daily sales, last 14 days', unit: 'money', series: [{ name: 'Sales', module: 'sales', points: daily(sales, 'amount') }] },
    breakdown: { title: 'Sales by category, 30 days', unit: 'money', module: 'sales', items: grouped(lines, 'category', 'value') },
    alerts,
  };
}

/** The dashboard, trimmed to what this person's role may see. */
export function dashboardFor(tenant: Tenant, permissions: string[]): Dashboard {
  const data = build(tenant);
  const sees = (module: string) => can(permissions, `${module}:view`);
  const finance = can(permissions, 'finance:view');
  return {
    kpis: data.kpis.filter((k) => (k.finance ? finance : sees(k.module))),
    flow: data.flow.filter((s) => sees(s.module)),
    trend: { ...data.trend, series: data.trend.series.filter((s) => sees(s.module)) },
    breakdown: sees(data.breakdown.module) ? data.breakdown : { ...data.breakdown, items: [] },
    alerts: data.alerts.filter((a) => sees(a.module)),
  };
}

const PURCHASE_SOURCE: Record<Vertical, { module: string; counts: (r: Row) => boolean }> = {
  steel: { module: 'scrap_receipts', counts: () => true },
  garments: { module: 'purchase_orders', counts: (r) => r.status === 'Received' },
  retail: { module: 'purchases', counts: (r) => r.status === 'Received' },
};

/** Six month profit view, cash position and receivables ageing. */
export function financeReport(tenant: Tenant) {
  const source = PURCHASE_SOURCE[tenant.vertical];
  const invoices = listRows(tenant.id, findModule(tenant.vertical, 'invoices')!).filter((i) => i.status === 'Issued');
  const expenses = rowsOf(tenant.id, 'expenses').filter((e) => e.status === 'Approved');
  const purchases = rowsOf(tenant.id, source.module).filter(source.counts);
  const payments = rowsOf(tenant.id, 'payments');
  // Counter sales are revenue as soon as they happen; they have no separate invoice.
  const counterSales = tenant.vertical === 'retail' ? rowsOf(tenant.id, 'sales').filter((s) => s.status !== 'Refunded') : [];

  const now = new Date();
  const months = Array.from({ length: 6 }, (_, i) =>
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (5 - i), 1)).toISOString().slice(0, 7),
  );
  const inMonth = (rows: Row[], m: string) => rows.filter((r) => String(r.date).startsWith(m));
  const monthly = months.map((month) => {
    const revenue = sum(inMonth(invoices, month), 'amount') + sum(inMonth(counterSales, month), 'amount');
    const materials = sum(inMonth(purchases, month), 'amount');
    const operating = sum(inMonth(expenses, month), 'amount');
    return { month, revenue: round(revenue), materials, operating, profit: round(revenue - materials - operating) };
  });

  const ageing = [
    { label: 'Not yet due', value: 0 }, { label: '1 to 30 days late', value: 0 },
    { label: '31 to 60 days late', value: 0 }, { label: 'Over 60 days late', value: 0 },
  ];
  for (const inv of invoices) {
    if (n(inv.balance) <= 0) continue;
    const late = Math.floor((Date.parse(today()) - Date.parse(inv.due_date)) / 86_400_000);
    ageing[late <= 0 ? 0 : late <= 30 ? 1 : late <= 60 ? 2 : 3].value += n(inv.balance);
  }

  return {
    monthly,
    ageing: ageing.map((a) => ({ ...a, value: round(a.value) })),
    cash: {
      received: sum(payments.filter((p) => p.direction === 'Received'), 'amount'),
      paidOut: sum(payments.filter((p) => p.direction === 'Paid out'), 'amount'),
      receivable: sum(invoices, 'balance'),
    },
    monthlyPayroll: sum(rowsOf(tenant.id, 'employees').filter((e) => e.status !== 'Left'), 'salary'),
    expensesByCategory: grouped(expenses, 'category', 'amount'),
  };
}

/**
 * Follows references in both directions from one record, so a user can see an
 * order or a heat from start to finish.
 */
export function trace(tenant: Tenant, moduleKey: string, id: string, permissions: string[]) {
  const modules = verticals[tenant.vertical].modules;
  const start = findModule(tenant.vertical, moduleKey)!;
  const first = rowsOf(tenant.id, moduleKey).find((r) => r.id === id);
  if (!first) return [];
  const seen = new Set<string>([id]);
  const queue = [{ module: start, row: first }];
  const found = [...queue];

  while (queue.length && found.length < 150) {
    const { module, row } = queue.shift()!;
    const neighbours = [...referencesTo(tenant, module, row)];
    for (const field of module.fields) {
      if (!field.ref || !row[field.key]) continue;
      const target = modules.find((m) => m.key === field.ref!.module)!;
      const hit = rowsOf(tenant.id, target.key).find((r) => r[field.ref!.key] === row[field.key]);
      if (hit) neighbours.push({ module: target, row: hit });
    }
    for (const next of neighbours) {
      if (seen.has(next.row.id)) continue;
      seen.add(next.row.id);
      found.push(next);
      // A customer or product links to nearly everything, so stop there.
      if (!next.module.master) queue.push(next);
    }
  }

  return modules
    .filter((m) => can(permissions, `${m.key}:view`))
    .map((m) => ({
      module: m.key,
      label: m.label,
      records: found.filter((f) => f.module.key === m.key).map((f) => {
        const row = present(tenant.id, m, f.row);
        return {
          id: row.id,
          title: String(row[m.titleKey]),
          date: m.dateKey ? row[m.dateKey] : undefined,
          status: m.status ? row[m.status.key] : undefined,
          current: row.id === id,
        };
      }),
    }))
    .filter((group) => group.records.length);
}
