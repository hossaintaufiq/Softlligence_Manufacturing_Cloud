import type { ModuleDef, VerticalDef } from './types';
import {
  area, attendanceModule, customersModule, date, docNo, employeesModule, expensesModule, grant,
  invoiceBalances, invoicesModule, money, n, num, paymentsModule, pct, ref, round, select, shortfalls, suppliersModule,
  text, total, within,
} from './fields';

export const ROD_SIZES = ['8MM', '10MM', '12MM', '16MM', '20MM', '25MM', '32MM'];
export const SCRAP_GRADES = ['HMS 1', 'HMS 2', 'Shredded', 'Plate cutting', 'Rolling end cut', 'Sponge iron'];

const modules: ModuleDef[] = [
  suppliersModule('Procurement'),
  {
    key: 'purchase_orders', label: 'Purchase orders', singular: 'Purchase order', group: 'Procurement', icon: 'clipboard',
    titleKey: 'po_no', dateKey: 'date', description: 'Scrap and consumables ordered from suppliers.',
    fields: [
      docNo('po_no', 'PO no.', 'PO'), date(),
      ref('supplier', 'Supplier', 'suppliers', 'name'),
      select('material', 'Material', [...SCRAP_GRADES, 'Ferro alloys', 'Refractory', 'Spares']),
      num('quantity_kg', 'Quantity', { unit: 'kg', required: true, min: 1 }),
      money('rate', 'Rate per kg', { required: true, min: 0 }),
      money('amount', 'Order value', { computed: true }),
      num('received_kg', 'Received', { unit: 'kg', computed: true }),
      select('status', 'Status', ['Draft', 'Approved', 'Closed', 'Cancelled']),
    ],
    status: { key: 'status', approval: ['Approved', 'Cancelled'] },
    compute: (d) => ({ amount: round(n(d.quantity_kg) * n(d.rate)) }),
    derive: (row, ctx) => ({ received_kg: ctx.sum('scrap_receipts', 'net_kg', (r) => r.po_no === row.po_no) }),
  },
  {
    key: 'weighbridge', label: 'Weighbridge', singular: 'Weighment', group: 'Procurement', icon: 'scale',
    titleKey: 'ticket_no', dateKey: 'date', description: 'Gate weighments for every truck in and out.',
    fields: [
      docNo('ticket_no', 'Ticket no.', 'WB'), date(),
      select('direction', 'Direction', ['Inward', 'Outward']),
      text('vehicle_no', 'Vehicle no.', { required: true }),
      text('party', 'Party', { required: true }),
      num('gross_kg', 'Gross', { unit: 'kg', required: true, min: 1 }),
      num('tare_kg', 'Tare', { unit: 'kg', required: true, min: 0 }),
      num('net_kg', 'Net', { unit: 'kg', computed: true }),
    ],
    compute: (d) => ({ net_kg: round(n(d.gross_kg) - n(d.tare_kg)) }),
    validate: (d) => {
      if (n(d.tare_kg) >= n(d.gross_kg)) return { tare_kg: 'Tare must be less than gross weight.' };
    },
  },
  {
    key: 'scrap_receipts', label: 'Scrap receipts', singular: 'Scrap receipt', group: 'Procurement', icon: 'package',
    titleKey: 'grn_no', dateKey: 'date', description: 'Material accepted into the scrap yard.',
    fields: [
      docNo('grn_no', 'GRN no.', 'GRN'), date(),
      ref('supplier', 'Supplier', 'suppliers', 'name'),
      ref('po_no', 'Purchase order', 'purchase_orders', 'po_no', { required: false }),
      ref('ticket_no', 'Weighbridge ticket', 'weighbridge', 'ticket_no', { required: false, table: false }),
      select('category', 'Scrap grade', SCRAP_GRADES),
      num('net_kg', 'Net weight', { unit: 'kg', required: true, min: 1 }),
      money('rate', 'Rate per kg', { required: true, min: 0 }),
      money('amount', 'Cost', { computed: true }),
      select('yard_bay', 'Yard bay', ['Bay A', 'Bay B', 'Bay C'], { table: false }),
    ],
    compute: (d) => ({ amount: round(n(d.net_kg) * n(d.rate)) }),
    validate: (d, ctx) => {
      const po = d.po_no ? ctx.find('purchase_orders', 'po_no', d.po_no) : undefined;
      if (po && po.supplier !== d.supplier) return { po_no: `${d.po_no} was raised on ${po.supplier}.` };
      if (po && (po.status === 'Draft' || po.status === 'Cancelled')) return { po_no: `${d.po_no} is not approved.` };
    },
  },
  {
    key: 'heats', label: 'Furnace heats', singular: 'Heat', group: 'Production', icon: 'flame',
    titleKey: 'heat_no', dateKey: 'date', description: 'Induction furnace melting, heat by heat.',
    fields: [
      docNo('heat_no', 'Heat no.', 'H'), date(),
      select('furnace', 'Furnace', ['Furnace 1', 'Furnace 2']),
      select('shift', 'Shift', ['A', 'B', 'C']),
      num('scrap_kg', 'Scrap charged', { unit: 'kg', required: true, min: 1 }),
      num('liquid_kg', 'Liquid steel', { unit: 'kg', required: true, min: 1 }),
      num('yield_pct', 'Yield', { unit: '%', computed: true }),
      num('power_kwh', 'Power', { unit: 'kWh', required: true, min: 0, table: false }),
      num('kwh_per_mt', 'Power per tonne', { unit: 'kWh/t', computed: true }),
      num('tap_temp_c', 'Tapping temp.', { unit: '°C', required: true, min: 1400, max: 1750, table: false }),
      num('runtime_min', 'Heat time', { unit: 'min', min: 0, table: false }),
      text('furnace_master', 'Furnace master', { table: false }),
    ],
    compute: (d) => ({
      yield_pct: pct(n(d.liquid_kg), n(d.scrap_kg)),
      kwh_per_mt: n(d.liquid_kg) ? round(n(d.power_kwh) / (n(d.liquid_kg) / 1000), 0) : 0,
    }),
    validate: (d, ctx) => {
      if (n(d.liquid_kg) > n(d.scrap_kg)) return { liquid_kg: 'Liquid steel cannot exceed the scrap charged.' };
      const inYard = ctx.sum('scrap_receipts', 'net_kg', () => true) - ctx.sum('heats', 'scrap_kg', () => true);
      return within('scrap_kg', n(d.scrap_kg), inYard, 'of scrap is in the yard', ' kg');
    },
  },
  {
    key: 'billets', label: 'Billet casting', singular: 'Casting', group: 'Production', icon: 'layers',
    titleKey: 'batch_no', dateKey: 'date', description: 'Continuous casting output from each heat.',
    fields: [
      docNo('batch_no', 'Batch no.', 'CC'), date(),
      ref('heat_no', 'Heat no.', 'heats', 'heat_no'),
      select('section', 'Section', ['100x100 mm', '130x130 mm', '150x150 mm']),
      num('output_kg', 'Billet output', { unit: 'kg', required: true, min: 1 }),
      num('loss_kg', 'Loss', { unit: 'kg', computed: true }),
      num('yield_pct', 'Yield', { unit: '%', computed: true }),
    ],
    compute: (d, ctx) => {
      const liquid = n(ctx.find('heats', 'heat_no', d.heat_no)?.liquid_kg);
      return { loss_kg: round(Math.max(liquid - n(d.output_kg), 0)), yield_pct: pct(n(d.output_kg), liquid) };
    },
    validate: (d, ctx) => {
      const liquid = n(ctx.find('heats', 'heat_no', d.heat_no)?.liquid_kg);
      const cast = ctx.sum('billets', 'output_kg', (r) => r.heat_no === d.heat_no);
      return within('output_kg', n(d.output_kg), liquid - cast, `of liquid steel remains from ${d.heat_no}`, ' kg');
    },
  },
  {
    key: 'rolling', label: 'Rolling mill', singular: 'Rolling run', group: 'Production', icon: 'cog',
    titleKey: 'run_no', dateKey: 'date', description: 'Billets rolled into rebar by size.',
    fields: [
      docNo('run_no', 'Run no.', 'RM'), date(),
      select('shift', 'Shift', ['A', 'B', 'C']),
      select('rod_size', 'Rod size', ROD_SIZES),
      num('billet_kg', 'Billet used', { unit: 'kg', required: true, min: 1 }),
      num('rod_kg', 'Rod produced', { unit: 'kg', required: true, min: 1 }),
      num('loss_kg', 'Loss', { unit: 'kg', computed: true }),
      num('yield_pct', 'Yield', { unit: '%', computed: true }),
    ],
    compute: (d) => ({ loss_kg: round(n(d.billet_kg) - n(d.rod_kg)), yield_pct: pct(n(d.rod_kg), n(d.billet_kg)) }),
    validate: (d, ctx) => {
      if (n(d.rod_kg) > n(d.billet_kg)) return { rod_kg: 'Rod output cannot exceed billet input.' };
      const stock = ctx.sum('billets', 'output_kg', () => true) - ctx.sum('rolling', 'billet_kg', () => true);
      return within('billet_kg', n(d.billet_kg), stock, 'of billet is in stock', ' kg');
    },
  },
  {
    key: 'quality', label: 'Quality lab', singular: 'Lab test', group: 'Quality', icon: 'flask',
    titleKey: 'test_no', dateKey: 'date', description: 'Spectrometer chemistry and mechanical tests per heat.',
    fields: [
      docNo('test_no', 'Test no.', 'QA'), date(),
      ref('heat_no', 'Heat no.', 'heats', 'heat_no'),
      num('c_pct', 'Carbon', { unit: '%', required: true, min: 0, max: 2 }),
      num('mn_pct', 'Manganese', { unit: '%', required: true, min: 0, max: 3 }),
      num('si_pct', 'Silicon', { unit: '%', min: 0, max: 2, table: false }),
      num('s_pct', 'Sulphur', { unit: '%', min: 0, max: 1, table: false }),
      num('p_pct', 'Phosphorus', { unit: '%', min: 0, max: 1, table: false }),
      num('ce_pct', 'Carbon equivalent', { unit: '%', computed: true }),
      num('yield_mpa', 'Yield strength', { unit: 'MPa', min: 0 }),
      num('tensile_mpa', 'Tensile strength', { unit: 'MPa', min: 0, table: false }),
      num('elongation_pct', 'Elongation', { unit: '%', min: 0, table: false }),
      select('result', 'Result', ['Pending', 'Passed', 'Rejected']),
    ],
    status: { key: 'result', approval: ['Passed', 'Rejected'] },
    compute: (d) => ({ ce_pct: round(n(d.c_pct) + n(d.mn_pct) / 6, 3) }),
  },
  {
    key: 'downtime', label: 'Downtime', singular: 'Stoppage', group: 'Plant', icon: 'wrench',
    titleKey: 'ticket_no', dateKey: 'date', description: 'Breakdowns, causes and the fix applied.',
    fields: [
      docNo('ticket_no', 'Ticket no.', 'DT'), date(),
      select('area', 'Area', ['Furnace', 'Casting', 'Rolling mill', 'Utilities']),
      select('category', 'Category', ['Mechanical', 'Electrical', 'Roll change', 'Power cut', 'Planned maintenance']),
      num('minutes', 'Duration', { unit: 'min', required: true, min: 1 }),
      area('cause', 'Root cause', { required: true, table: true }),
      area('action', 'Action taken'),
      select('status', 'Status', ['Open', 'Resolved']),
    ],
    status: { key: 'status' },
  },
  {
    key: 'utilities', label: 'Power and gas', singular: 'Utility reading', group: 'Plant', icon: 'zap',
    titleKey: 'date', dateKey: 'date', description: 'Daily energy consumption.',
    fields: [
      date('date', 'Date', { unique: true }),
      num('power_kwh', 'Power', { unit: 'kWh', required: true, min: 0 }),
      num('gas_nm3', 'Gas', { unit: 'Nm³', min: 0 }),
      num('peak_kva', 'Peak demand', { unit: 'kVA', min: 0 }),
      money('cost', 'Energy cost', { required: true, min: 0 }),
    ],
  },
  customersModule('Sales'),
  {
    key: 'sales_orders', label: 'Sales orders', singular: 'Sales order', group: 'Sales', icon: 'cart',
    titleKey: 'order_no', dateKey: 'date', description: 'Rebar ordered by customers and how much has shipped.',
    fields: [
      docNo('order_no', 'Order no.', 'SO'), date(),
      ref('customer', 'Customer', 'customers', 'name'),
      select('rod_size', 'Rod size', ROD_SIZES),
      num('quantity_kg', 'Quantity', { unit: 'kg', required: true, min: 1 }),
      money('rate', 'Rate per kg', { required: true, min: 0 }),
      money('amount', 'Order value', { computed: true }),
      num('dispatched_kg', 'Dispatched', { unit: 'kg', computed: true }),
      date('deliver_by', 'Deliver by', { required: false }),
      select('status', 'Status', ['Draft', 'Confirmed', 'Completed', 'Cancelled']),
    ],
    status: { key: 'status', approval: ['Confirmed', 'Cancelled'] },
    compute: (d) => ({ amount: round(n(d.quantity_kg) * n(d.rate)) }),
    derive: (row, ctx) => ({ dispatched_kg: ctx.sum('dispatches', 'quantity_kg', (r) => r.order_no === row.order_no) }),
  },
  {
    key: 'dispatches', label: 'Dispatches', singular: 'Dispatch', group: 'Sales', icon: 'send',
    titleKey: 'challan_no', dateKey: 'date', description: 'Delivery challans against sales orders.',
    fields: [
      docNo('challan_no', 'Challan no.', 'CH'), date(),
      ref('order_no', 'Sales order', 'sales_orders', 'order_no'),
      num('quantity_kg', 'Quantity', { unit: 'kg', required: true, min: 1 }),
      text('vehicle_no', 'Vehicle no.', { required: true }),
      text('driver', 'Driver', { table: false }),
      select('status', 'Delivery', ['Loading', 'In transit', 'Delivered']),
    ],
    status: { key: 'status' },
    validate: (d, ctx) => {
      const order = ctx.find('sales_orders', 'order_no', d.order_no);
      if (!order) return;
      if (order.status === 'Draft' || order.status === 'Cancelled') {
        return { order_no: 'Confirm the sales order before dispatching.' };
      }
      const shipped = ctx.sum('dispatches', 'quantity_kg', (r) => r.order_no === d.order_no);
      const over = within('quantity_kg', n(d.quantity_kg), n(order.quantity_kg) - shipped, 'is left to ship on this order', ' kg');
      if (over) return over;
      const made = ctx.sum('rolling', 'rod_kg', (r) => r.rod_size === order.rod_size);
      const sent = ctx.sum('dispatches', 'quantity_kg', (r) => ctx.find('sales_orders', 'order_no', r.order_no)?.rod_size === order.rod_size);
      return within('quantity_kg', n(d.quantity_kg), made - sent, `of ${order.rod_size} rod is in stock`, ' kg');
    },
  },
  invoicesModule('Finance', [ref('order_no', 'Sales order', 'sales_orders', 'order_no', { required: false })]),
  paymentsModule('Finance'),
  expensesModule('Finance', ['Power', 'Wages', 'Maintenance', 'Transport', 'Consumables', 'Administration', 'Tax']),
  employeesModule('People', ['Furnace', 'Casting', 'Rolling mill', 'Quality', 'Stores', 'Sales', 'Accounts', 'Administration']),
  attendanceModule('People'),
];

const production = ['heats', 'billets', 'rolling'];
const procurement = ['suppliers', 'purchase_orders', 'weighbridge', 'scrap_receipts'];
const sales = ['customers', 'sales_orders', 'dispatches'];
const finance = ['invoices', 'payments', 'expenses'];

export const steel: VerticalDef = {
  key: 'steel',
  name: 'Steel',
  groups: ['Procurement', 'Production', 'Quality', 'Plant', 'Sales', 'Finance', 'People'],
  modules,
  invariants: (ctx) => {
    const sizeOf = (orderNo: string) => ctx.find('sales_orders', 'order_no', orderNo)?.rod_size;
    return shortfalls([
      [total(ctx, 'scrap_receipts', 'net_kg') - total(ctx, 'heats', 'scrap_kg'), 'The furnaces would have melted more scrap than the yard received.'],
      [total(ctx, 'billets', 'output_kg') - total(ctx, 'rolling', 'billet_kg'), 'The mill would have rolled more billet than was cast.'],
      ...ctx.rows('heats').map((h): [number, string] => [
        n(h.liquid_kg) - total(ctx, 'billets', 'output_kg', (b) => b.heat_no === h.heat_no),
        `Heat ${h.heat_no} would have cast more billet than it melted.`,
      ]),
      ...ROD_SIZES.map((size): [number, string] => [
        total(ctx, 'rolling', 'rod_kg', (r) => r.rod_size === size) - total(ctx, 'dispatches', 'quantity_kg', (d) => sizeOf(d.order_no) === size),
        `More ${size} rod would be dispatched than was rolled.`,
      ]),
      ...invoiceBalances(ctx),
    ]);
  },
  roles: [
    { slug: 'plant-manager', name: 'Plant manager', description: 'Runs production, quality and plant. Can view everything else.',
      permissions: ['*:view', '*:export', ...grant([...production, 'quality', 'downtime', 'utilities'], 'ceda'), ...grant(['attendance'], 'ced')] },
    { slug: 'procurement-officer', name: 'Procurement officer', description: 'Suppliers, purchase orders, gate and yard.',
      permissions: grant(procurement, 'vcex') },
    { slug: 'production-operator', name: 'Production operator', description: 'Logs heats, casting, rolling and stoppages.',
      permissions: [...grant([...production, 'downtime', 'utilities'], 'vc'), ...grant(['scrap_receipts'], 'v')] },
    { slug: 'quality-inspector', name: 'Quality inspector', description: 'Records and signs off lab tests.',
      permissions: [...grant(['quality'], 'vceax'), ...grant(['heats', 'billets'], 'v')] },
    { slug: 'sales-manager', name: 'Sales manager', description: 'Customers, orders and dispatch.',
      permissions: [...grant(sales, 'vcedax'), ...grant(['invoices', 'payments', 'rolling'], 'v')] },
    { slug: 'accountant', name: 'Accountant', description: 'Invoices, payments, expenses and financial reports.',
      permissions: [...grant(finance, 'vcedax'), ...grant([...sales, 'suppliers', 'purchase_orders', 'scrap_receipts', 'employees'], 'vx'), 'finance:view'] },
    { slug: 'hr-officer', name: 'HR officer', description: 'Employees and attendance.',
      permissions: grant(['employees', 'attendance'], 'vcedx') },
  ],
};
