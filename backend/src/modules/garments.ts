import type { ModuleDef, RuleContext, VerticalDef } from './types';
import type { RecordData } from '../core/types';
import {
  area, attendanceModule, customersModule, date, docNo, employeesModule, expensesModule, grant,
  invoiceBalances, invoicesModule, money, n, num, paymentsModule, pct, ref, round, select, shortfalls, suppliersModule,
  text, total, within,
} from './fields';

const LINES = ['Line 1', 'Line 2', 'Line 3', 'Line 4', 'Line 5', 'Line 6'];
const MATERIAL = ['Fabric', 'Trims', 'Thread', 'Accessories', 'Chemicals', 'Packaging'];

const orderRef = () => ref('order_no', 'Order', 'orders', 'order_no');

/** Pieces that have left one stage and not yet been consumed by the next. */
function available(ctx: RuleContext, d: RecordData, source: [string, string], used: [string, string]) {
  const made = ctx.sum(source[0], source[1], (r) => r.order_no === d.order_no);
  const taken = ctx.sum(used[0], used[1], (r) => r.order_no === d.order_no);
  return made - taken;
}

const modules: ModuleDef[] = [
  customersModule('Merchandising', 'Buyers', 'Buyer'),
  {
    key: 'orders', label: 'Orders', singular: 'Order', group: 'Merchandising', icon: 'clipboard',
    titleKey: 'order_no', dateKey: 'date', description: 'Buyer orders by style, with shipment deadline and progress.',
    fields: [
      docNo('order_no', 'Order no.', 'GO'), date(),
      ref('customer', 'Buyer', 'customers', 'name'),
      text('style_no', 'Style no.', { required: true }),
      text('item', 'Garment', { required: true }),
      num('quantity', 'Quantity', { unit: 'pcs', required: true, min: 1 }),
      money('unit_price', 'Unit price', { required: true, min: 0 }),
      money('amount', 'Order value', { computed: true }),
      date('ship_date', 'Ship by'),
      num('shipped_qty', 'Shipped', { unit: 'pcs', computed: true }),
      select('status', 'Status', ['Enquiry', 'Confirmed', 'In production', 'Completed', 'Cancelled']),
    ],
    status: { key: 'status', approval: ['Confirmed', 'Cancelled'] },
    compute: (d) => ({ amount: round(n(d.quantity) * n(d.unit_price)) }),
    derive: (row, ctx) => ({ shipped_qty: ctx.sum('shipments', 'quantity', (r) => r.order_no === row.order_no) }),
  },
  {
    key: 'samples', label: 'Samples', singular: 'Sample', group: 'Merchandising', icon: 'shirt',
    titleKey: 'sample_no', dateKey: 'date', description: 'Sample submissions and buyer approval.',
    fields: [
      docNo('sample_no', 'Sample no.', 'SMP'), date(), orderRef(),
      select('type', 'Sample type', ['Proto', 'Fit', 'Size set', 'Pre-production', 'Shipment']),
      date('sent_on', 'Sent to buyer', { required: false }),
      area('comments', 'Buyer comments'),
      select('status', 'Status', ['In making', 'Sent', 'Approved', 'Rejected']),
    ],
    status: { key: 'status', approval: ['Approved', 'Rejected'] },
  },
  {
    key: 'costings', label: 'Costing', singular: 'Cost sheet', group: 'Merchandising', icon: 'calculator',
    titleKey: 'sheet_no', dateKey: 'date', description: 'Cost per piece against the quoted price.',
    fields: [
      docNo('sheet_no', 'Sheet no.', 'CS'), date(), orderRef(),
      money('fabric', 'Fabric per pc', { required: true, min: 0 }),
      money('trims', 'Trims per pc', { required: true, min: 0 }),
      money('cm', 'Cut and make per pc', { required: true, min: 0 }),
      money('overhead', 'Overhead per pc', { min: 0, table: false }),
      money('total', 'Cost per pc', { computed: true }),
      num('margin_pct', 'Margin', { unit: '%', computed: true }),
    ],
    compute: (d, ctx) => {
      const total = round(n(d.fabric) + n(d.trims) + n(d.cm) + n(d.overhead));
      const price = n(ctx.find('orders', 'order_no', d.order_no)?.unit_price);
      return { total, margin_pct: pct(price - total, price) };
    },
  },
  suppliersModule('Supply chain'),
  {
    key: 'materials', label: 'Material stock', singular: 'Material', group: 'Supply chain', icon: 'package',
    titleKey: 'code', description: 'Fabric and trims on hand, with reorder levels.', master: true,
    fields: [
      docNo('code', 'Code', 'MAT'),
      text('name', 'Description', { required: true }),
      select('category', 'Category', MATERIAL),
      select('unit', 'Unit', ['kg', 'm', 'pcs', 'cone', 'box']),
      num('opening_qty', 'Opening stock', { min: 0, default: 0, table: false }),
      num('reorder_level', 'Reorder level', { min: 0, required: true }),
      num('on_hand', 'On hand', { computed: true }),
      text('stock_state', 'Stock', { computed: true }),
    ],
    derive: (row, ctx) => {
      const on_hand = round(
        n(row.opening_qty) +
        ctx.sum('purchase_orders', 'quantity', (r) => r.material === row.code && r.status === 'Received') -
        ctx.sum('material_issues', 'quantity', (r) => r.material === row.code),
      );
      return { on_hand, stock_state: on_hand <= n(row.reorder_level) ? 'Reorder' : 'Sufficient' };
    },
  },
  {
    key: 'purchase_orders', label: 'Purchase orders', singular: 'Purchase order', group: 'Supply chain', icon: 'cart',
    titleKey: 'po_no', dateKey: 'date', description: 'Material bookings. Stock rises when a PO is marked received.',
    fields: [
      docNo('po_no', 'PO no.', 'PO'), date(),
      ref('supplier', 'Supplier', 'suppliers', 'name'),
      ref('material', 'Material', 'materials', 'code'),
      ref('order_no', 'For order', 'orders', 'order_no', { required: false }),
      num('quantity', 'Quantity', { required: true, min: 0.01 }),
      money('rate', 'Rate', { required: true, min: 0 }),
      money('amount', 'Value', { computed: true }),
      select('status', 'Status', ['Draft', 'Approved', 'Received', 'Cancelled']),
    ],
    status: { key: 'status', approval: ['Approved', 'Cancelled'] },
    compute: (d) => ({ amount: round(n(d.quantity) * n(d.rate)) }),
  },
  {
    key: 'material_issues', label: 'Material issues', singular: 'Issue', group: 'Supply chain', icon: 'send',
    titleKey: 'issue_no', dateKey: 'date', description: 'Material released from store to the floor.',
    fields: [
      docNo('issue_no', 'Issue no.', 'ISS'), date(),
      ref('material', 'Material', 'materials', 'code'),
      orderRef(),
      num('quantity', 'Quantity', { required: true, min: 0.01 }),
      text('issued_to', 'Issued to', { required: true }),
    ],
    validate: (d, ctx) => {
      const mat = ctx.find('materials', 'code', d.material);
      if (!mat) return;
      const stock =
        n(mat.opening_qty) +
        ctx.sum('purchase_orders', 'quantity', (r) => r.material === d.material && r.status === 'Received') -
        ctx.sum('material_issues', 'quantity', (r) => r.material === d.material);
      return within('quantity', n(d.quantity), stock, 'is in stock', ` ${mat.unit}`);
    },
  },
  {
    key: 'plans', label: 'Production plan', singular: 'Plan', group: 'Production', icon: 'calendar',
    titleKey: 'plan_no', dateKey: 'date', description: 'Which line sews which order, and when.',
    fields: [
      docNo('plan_no', 'Plan no.', 'PL'), date(), orderRef(),
      select('line', 'Sewing line', LINES),
      date('start_date', 'Start'),
      date('end_date', 'Finish'),
      num('daily_target', 'Daily target', { unit: 'pcs', required: true, min: 1 }),
      select('status', 'Status', ['Planned', 'Running', 'Done']),
    ],
    status: { key: 'status' },
    validate: (d) => {
      if (d.end_date < d.start_date) return { end_date: 'Finish date is before the start date.' };
    },
  },
  {
    key: 'cutting', label: 'Cutting', singular: 'Cutting entry', group: 'Production', icon: 'scissors',
    titleKey: 'cut_no', dateKey: 'date', description: 'Pieces cut per order.',
    fields: [
      docNo('cut_no', 'Cut no.', 'CUT'), date(), orderRef(),
      num('quantity', 'Pieces cut', { unit: 'pcs', required: true, min: 1 }),
      num('fabric_used_kg', 'Fabric used', { unit: 'kg', min: 0 }),
      num('wastage_pct', 'Wastage', { unit: '%', min: 0, max: 100 }),
    ],
    validate: (d, ctx) => {
      const order = ctx.find('orders', 'order_no', d.order_no);
      if (!order) return;
      if (order.status === 'Enquiry' || order.status === 'Cancelled') return { order_no: 'Confirm the order before cutting.' };
      const cut = ctx.sum('cutting', 'quantity', (r) => r.order_no === d.order_no);
      return within('quantity', n(d.quantity), Math.floor(n(order.quantity) * 1.05) - cut, 'pieces can still be cut (5% allowance)');
    },
  },
  {
    key: 'print_embroidery', label: 'Print and embroidery', singular: 'Job', group: 'Production', icon: 'palette',
    titleKey: 'job_no', dateKey: 'date', description: 'Decoration work on cut panels.',
    fields: [
      docNo('job_no', 'Job no.', 'PE'), date(), orderRef(),
      select('process', 'Process', ['Screen print', 'Heat transfer', 'Embroidery', 'Wash']),
      num('quantity', 'Pieces', { unit: 'pcs', required: true, min: 1 }),
      num('rejected', 'Rejected', { unit: 'pcs', min: 0, default: 0 }),
      select('status', 'Status', ['Sent', 'In process', 'Returned']),
    ],
    status: { key: 'status' },
  },
  {
    key: 'sewing', label: 'Sewing', singular: 'Sewing output', group: 'Production', icon: 'activity',
    titleKey: 'entry_no', dateKey: 'date', description: 'Daily line output and efficiency.',
    fields: [
      docNo('entry_no', 'Entry no.', 'SW'), date(), orderRef(),
      select('line', 'Line', LINES),
      num('quantity', 'Pieces sewn', { unit: 'pcs', required: true, min: 1 }),
      num('operators', 'Operators', { required: true, min: 1 }),
      num('hours', 'Hours', { required: true, min: 1, max: 24, default: 10 }),
      num('smv', 'SMV', { unit: 'min', required: true, min: 0.1, help: 'Standard minutes to sew one piece.' }),
      num('efficiency_pct', 'Efficiency', { unit: '%', computed: true }),
    ],
    compute: (d) => ({ efficiency_pct: pct(n(d.quantity) * n(d.smv), n(d.operators) * n(d.hours) * 60) }),
    validate: (d, ctx) => within('quantity', n(d.quantity), available(ctx, d, ['cutting', 'quantity'], ['sewing', 'quantity']), 'cut pieces are waiting to be sewn'),
  },
  {
    key: 'finishing', label: 'Finishing and packing', singular: 'Packing entry', group: 'Production', icon: 'box',
    titleKey: 'pack_no', dateKey: 'date', description: 'Pieces pressed, checked and packed into cartons.',
    fields: [
      docNo('pack_no', 'Pack no.', 'PK'), date(), orderRef(),
      num('quantity', 'Pieces packed', { unit: 'pcs', required: true, min: 1 }),
      num('cartons', 'Cartons', { required: true, min: 1 }),
    ],
    validate: (d, ctx) => within('quantity', n(d.quantity), available(ctx, d, ['sewing', 'quantity'], ['finishing', 'quantity']), 'sewn pieces are waiting to be packed'),
  },
  {
    key: 'inspections', label: 'Quality inspections', singular: 'Inspection', group: 'Quality', icon: 'shield',
    titleKey: 'inspection_no', dateKey: 'date', description: 'Inline and final inspection results.',
    fields: [
      docNo('inspection_no', 'Inspection no.', 'QC'), date(), orderRef(),
      select('stage', 'Stage', ['Fabric', 'Cutting', 'Inline sewing', 'End line', 'Final']),
      num('checked', 'Checked', { unit: 'pcs', required: true, min: 1 }),
      num('defects', 'Defects', { unit: 'pcs', required: true, min: 0 }),
      num('defect_rate', 'Defect rate', { unit: '%', computed: true }),
      text('inspector', 'Inspector', { required: true }),
      select('result', 'Result', ['Pending', 'Passed', 'Rejected']),
    ],
    status: { key: 'result', approval: ['Passed', 'Rejected'] },
    compute: (d) => ({ defect_rate: pct(n(d.defects), n(d.checked)) }),
    validate: (d) => {
      if (n(d.defects) > n(d.checked)) return { defects: 'Defects cannot exceed pieces checked.' };
    },
  },
  {
    key: 'letters_of_credit', label: 'Letters of credit', singular: 'LC', group: 'Commercial', icon: 'file',
    titleKey: 'lc_no', dateKey: 'date', description: 'Export LCs backing buyer orders.',
    fields: [
      text('lc_no', 'LC no.', { required: true, unique: true }), date(), orderRef(),
      text('bank', 'Issuing bank', { required: true }),
      money('value', 'LC value', { required: true, min: 0 }),
      date('expiry_date', 'Expires'),
      select('status', 'Status', ['Received', 'Accepted', 'Realised', 'Expired']),
    ],
    status: { key: 'status', approval: ['Accepted', 'Realised'] },
  },
  {
    key: 'shipments', label: 'Shipments', singular: 'Shipment', group: 'Commercial', icon: 'ship',
    titleKey: 'shipment_no', dateKey: 'date', description: 'Cartons shipped to buyers.',
    fields: [
      docNo('shipment_no', 'Shipment no.', 'SHP'), date(), orderRef(),
      num('quantity', 'Pieces', { unit: 'pcs', required: true, min: 1 }),
      select('mode', 'Mode', ['Sea', 'Air', 'Road']),
      text('bl_no', 'B/L or AWB no.'),
      text('destination', 'Destination', { required: true }),
      select('status', 'Status', ['Booked', 'Shipped', 'Delivered']),
    ],
    status: { key: 'status' },
    validate: (d, ctx) => within('quantity', n(d.quantity), available(ctx, d, ['finishing', 'quantity'], ['shipments', 'quantity']), 'packed pieces are ready to ship'),
  },
  invoicesModule('Finance', [ref('order_no', 'Order', 'orders', 'order_no', { required: false })]),
  paymentsModule('Finance'),
  expensesModule('Finance', ['Wages', 'Utilities', 'Maintenance', 'Freight', 'Compliance', 'Administration', 'Tax']),
  employeesModule('People', ['Merchandising', 'Cutting', 'Sewing', 'Finishing', 'Quality', 'Store', 'Commercial', 'Accounts', 'Administration']),
  attendanceModule('People'),
];

const merchandising = ['customers', 'orders', 'samples', 'costings'];
const supply = ['suppliers', 'materials', 'purchase_orders', 'material_issues'];
const production = ['plans', 'cutting', 'print_embroidery', 'sewing', 'finishing'];
const commercial = ['letters_of_credit', 'shipments'];
const finance = ['invoices', 'payments', 'expenses'];

export const garments: VerticalDef = {
  key: 'garments',
  name: 'Garments',
  groups: ['Merchandising', 'Supply chain', 'Production', 'Quality', 'Commercial', 'Finance', 'People'],
  modules,
  invariants: (ctx) => shortfalls([
    ...ctx.rows('materials').map((m): [number, string] => [
      n(m.opening_qty) +
      total(ctx, 'purchase_orders', 'quantity', (r) => r.material === m.code && r.status === 'Received') -
      total(ctx, 'material_issues', 'quantity', (r) => r.material === m.code),
      `More of ${m.code} would be issued than was ever in stock.`,
    ]),
    ...ctx.rows('orders').flatMap((o): [number, string][] => {
      const of = (module: string) => total(ctx, module, 'quantity', (r) => r.order_no === o.order_no);
      return [
        [of('cutting') - of('sewing'), `${o.order_no} would have more pieces sewn than cut.`],
        [of('sewing') - of('finishing'), `${o.order_no} would have more pieces packed than sewn.`],
        [of('finishing') - of('shipments'), `${o.order_no} would have more pieces shipped than packed.`],
      ];
    }),
    ...invoiceBalances(ctx),
  ]),
  roles: [
    { slug: 'factory-manager', name: 'Factory manager', description: 'Runs production and quality. Can view everything else.',
      permissions: ['*:view', '*:export', ...grant([...production, 'inspections'], 'ceda'), ...grant(['attendance'], 'ced')] },
    { slug: 'merchandiser', name: 'Merchandiser', description: 'Buyers, orders, samples and costing.',
      permissions: [...grant(merchandising, 'vcedax'), ...grant([...production, 'materials', 'shipments'], 'v')] },
    { slug: 'store-officer', name: 'Store and purchase officer', description: 'Suppliers, purchasing and material stock.',
      permissions: [...grant(supply, 'vcex'), ...grant(['orders'], 'v')] },
    { slug: 'line-supervisor', name: 'Line supervisor', description: 'Logs cutting, sewing and packing output.',
      permissions: [...grant(production, 'vc'), ...grant(['orders'], 'v'), ...grant(['attendance'], 'vc'), ...grant(['employees'], 'v')] },
    { slug: 'quality-inspector', name: 'Quality inspector', description: 'Inspections and sample checks.',
      permissions: [...grant(['inspections'], 'vceax'), ...grant(['orders', 'sewing', 'samples'], 'v')] },
    { slug: 'commercial-officer', name: 'Commercial officer', description: 'Letters of credit, shipments and export documents.',
      permissions: [...grant(commercial, 'vcedax'), ...grant(['orders', 'customers', 'finishing', 'invoices'], 'v')] },
    { slug: 'accountant', name: 'Accountant', description: 'Invoices, payments, expenses and financial reports.',
      permissions: [...grant(finance, 'vcedax'), ...grant(['customers', 'orders', 'suppliers', 'purchase_orders', 'shipments', 'employees'], 'vx'), 'finance:view'] },
    { slug: 'hr-officer', name: 'HR officer', description: 'Employees and attendance.',
      permissions: grant(['employees', 'attendance'], 'vcedx') },
  ],
};
