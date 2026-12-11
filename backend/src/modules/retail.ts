import type { ModuleDef, RuleContext, VerticalDef } from './types';
import type { Row } from '../core/types';
import {
  area, attendanceModule, customersModule, date, docNo, employeesModule, expensesModule, grant,
  invoiceBalances, invoicesModule, money, n, num, paymentsModule, pct, phone, ref, round, select, shortfalls,
  suppliersModule, text, within,
} from './fields';

export interface SaleLine { sku: string; name: string; qty: number; price: number }

const CATEGORIES = ['Grocery', 'Household', 'Hardware', 'Safety', 'Electrical', 'Stationery', 'Other'];

/** Units sold of a product across sales that were not refunded. */
function sold(ctx: RuleContext, sku: string) {
  return ctx.rows('sales')
    .filter((s) => s.id !== ctx.editingId && s.status !== 'Refunded')
    .reduce((total, s) => total + ((s.items as SaleLine[]) || [])
      .filter((l) => l.sku === sku)
      .reduce((a, l) => a + n(l.qty), 0), 0);
}

export function stockOnHand(ctx: RuleContext, product: Row) {
  return round(
    n(product.opening_qty) +
    ctx.sum('purchases', 'quantity', (r) => r.product === product.sku && r.status === 'Received') +
    ctx.sum('stock_adjustments', 'quantity', (r) => r.product === product.sku) +
    ctx.sum('returns', 'quantity', (r) => r.product === product.sku && r.restock === 'Return to shelf' && r.status === 'Approved') -
    sold(ctx, product.sku),
  );
}

const modules: ModuleDef[] = [
  {
    key: 'sales', label: 'Sales', singular: 'Sale', group: 'Selling', icon: 'cart', titleKey: 'invoice_no', dateKey: 'date',
    description: 'Every counter and phone sale. Stock updates automatically.',
    fields: [
      docNo('invoice_no', 'Receipt no.', 'RCP'), date(),
      text('customer', 'Customer', { default: 'Walk-in' }),
      { key: 'items', label: 'Items', type: 'lines', required: true, table: false },
      num('units', 'Units', { computed: true }),
      money('subtotal', 'Subtotal', { computed: true, table: false }),
      money('discount', 'Discount', { min: 0, default: 0, table: false }),
      money('amount', 'Total', { computed: true }),
      money('cost', 'Cost of goods', { computed: true, table: false }),
      select('payment_mode', 'Paid by', ['Cash', 'Card', 'Mobile banking', 'Credit']),
      select('status', 'Status', ['Paid', 'Due', 'Refunded']),
    ],
    status: { key: 'status', approval: ['Refunded'] },
    compute: (d, ctx) => {
      // Prices and costs come from the catalogue, never from the browser. A line
      // already on a saved sale keeps what was charged then.
      const saved = ctx.rows('sales').find((s) => s.id === ctx.editingId)?.items as (SaleLine & { cost: number })[] | undefined;
      const items = ((d.items as SaleLine[]) || []).map((line) => {
        const product = ctx.find('products', 'sku', line.sku);
        const sold = saved?.find((l) => l.sku === line.sku);
        return {
          sku: String(line.sku),
          name: String(sold?.name ?? product?.name ?? line.sku),
          qty: n(line.qty),
          price: n(sold?.price ?? product?.price),
          cost: n(sold?.cost ?? product?.cost),
        };
      });
      const subtotal = round(items.reduce((a, l) => a + l.qty * l.price, 0));
      return {
        items,
        units: items.reduce((a, l) => a + l.qty, 0),
        subtotal,
        amount: round(subtotal - n(d.discount)),
        cost: round(items.reduce((a, l) => a + l.qty * l.cost, 0)),
      };
    },
    validate: (d, ctx) => {
      const items = (d.items as SaleLine[]) || [];
      if (!items.length) return { items: 'Add at least one item.' };
      const wanted = new Map<string, number>();
      for (const line of items) {
        if (!ctx.find('products', 'sku', line.sku)) return { items: `Unknown product ${line.sku}.` };
        if (!Number.isInteger(n(line.qty)) || n(line.qty) < 1) return { items: 'Quantities must be whole numbers of 1 or more.' };
        wanted.set(line.sku, (wanted.get(line.sku) || 0) + n(line.qty));
      }
      if (d.status !== 'Refunded') {
        for (const [sku, qty] of wanted) {
          const product = ctx.find('products', 'sku', sku)!;
          const over = within('items', qty, stockOnHand(ctx, product), `of ${product.name} in stock`);
          if (over) return over;
        }
      }
      if (n(d.discount) > n(d.subtotal)) return { discount: 'Discount is larger than the subtotal.' };
    },
  },
  customersModule('Selling'),
  {
    key: 'deliveries', label: 'Deliveries', singular: 'Delivery', group: 'Selling', icon: 'send', titleKey: 'delivery_no', dateKey: 'date',
    description: 'Orders going out to customers.',
    fields: [
      docNo('delivery_no', 'Delivery no.', 'DLV'), date(),
      ref('invoice_no', 'Receipt', 'sales', 'invoice_no'),
      text('rider', 'Rider', { required: true }),
      area('address', 'Address', { required: true, table: true }),
      phone('phone', 'Phone'),
      select('status', 'Status', ['Packing', 'On the way', 'Delivered', 'Failed']),
    ],
    status: { key: 'status' },
  },
  {
    key: 'returns', label: 'Returns', singular: 'Return', group: 'Selling', icon: 'undo', titleKey: 'return_no', dateKey: 'date',
    description: 'Goods brought back, and whether they go back on the shelf.',
    fields: [
      docNo('return_no', 'Return no.', 'RET'), date(),
      ref('invoice_no', 'Receipt', 'sales', 'invoice_no'),
      ref('product', 'Product', 'products', 'sku'),
      num('quantity', 'Quantity', { required: true, min: 1 }),
      money('refund', 'Refund amount', { required: true, min: 0 }),
      select('restock', 'Goods', ['Return to shelf', 'Write off']),
      area('reason', 'Reason', { required: true }),
      select('status', 'Status', ['Requested', 'Approved', 'Declined']),
    ],
    status: { key: 'status', approval: ['Approved', 'Declined'] },
    validate: (d, ctx) => {
      const sale = ctx.find('sales', 'invoice_no', d.invoice_no);
      const bought = ((sale?.items as SaleLine[]) || []).filter((l) => l.sku === d.product).reduce((a, l) => a + n(l.qty), 0);
      const already = ctx.sum('returns', 'quantity', (r) => r.invoice_no === d.invoice_no && r.product === d.product && r.status !== 'Declined');
      return within('quantity', n(d.quantity), bought - already, 'of this product can be returned on that receipt');
    },
  },
  {
    key: 'products', label: 'Products', singular: 'Product', group: 'Stock', icon: 'tag', titleKey: 'sku', master: true,
    description: 'Catalogue, prices and live stock.',
    fields: [
      docNo('sku', 'SKU', 'SKU'),
      text('name', 'Product name', { required: true }),
      select('category', 'Category', CATEGORIES),
      money('cost', 'Cost price', { required: true, min: 0 }),
      money('price', 'Selling price', { required: true, min: 0 }),
      num('margin_pct', 'Margin', { unit: '%', computed: true }),
      num('opening_qty', 'Opening stock', { min: 0, default: 0, table: false }),
      num('reorder_level', 'Reorder level', { min: 0, required: true, table: false }),
      num('on_hand', 'In stock', { computed: true }),
      text('stock_state', 'Stock', { computed: true }),
    ],
    compute: (d) => ({ margin_pct: pct(n(d.price) - n(d.cost), n(d.price)) }),
    derive: (row, ctx) => {
      const on_hand = stockOnHand(ctx, row);
      return { on_hand, stock_state: on_hand <= 0 ? 'Out of stock' : on_hand <= n(row.reorder_level) ? 'Reorder' : 'Sufficient' };
    },
  },
  suppliersModule('Stock'),
  {
    key: 'purchases', label: 'Purchases', singular: 'Purchase', group: 'Stock', icon: 'truck', titleKey: 'po_no', dateKey: 'date',
    description: 'Stock ordered from suppliers. Counted when received.',
    fields: [
      docNo('po_no', 'PO no.', 'PO'), date(),
      ref('supplier', 'Supplier', 'suppliers', 'name'),
      ref('product', 'Product', 'products', 'sku'),
      num('quantity', 'Quantity', { required: true, min: 1 }),
      money('rate', 'Unit cost', { required: true, min: 0 }),
      money('amount', 'Value', { computed: true }),
      select('status', 'Status', ['Draft', 'Ordered', 'Received', 'Cancelled']),
    ],
    status: { key: 'status', approval: ['Cancelled'] },
    compute: (d) => ({ amount: round(n(d.quantity) * n(d.rate)) }),
  },
  {
    key: 'stock_adjustments', label: 'Stock adjustments', singular: 'Adjustment', group: 'Stock', icon: 'sliders', titleKey: 'adj_no', dateKey: 'date',
    description: 'Corrections after counting, damage or expiry.',
    fields: [
      docNo('adj_no', 'Adjustment no.', 'ADJ'), date(),
      ref('product', 'Product', 'products', 'sku'),
      num('quantity', 'Change', { required: true, help: 'Use a negative number to remove stock.' }),
      select('reason', 'Reason', ['Stock count', 'Damaged', 'Expired', 'Lost']),
      area('notes', 'Notes'),
    ],
    validate: (d, ctx) => {
      const product = ctx.find('products', 'sku', d.product);
      if (product && n(d.quantity) < 0) {
        return within('quantity', -n(d.quantity), stockOnHand(ctx, product), 'is in stock to remove');
      }
    },
  },
  {
    key: 'campaigns', label: 'Campaigns', singular: 'Campaign', group: 'Marketing', icon: 'megaphone', titleKey: 'name', dateKey: 'date',
    description: 'Promotions and their results.',
    fields: [
      text('name', 'Campaign name', { required: true, unique: true }), date('date', 'Starts'),
      date('end_date', 'Ends'),
      select('channel', 'Channel', ['In store', 'SMS', 'Social media', 'Leaflet']),
      num('discount_pct', 'Discount', { unit: '%', min: 0, max: 90 }),
      money('budget', 'Budget', { min: 0 }),
      select('status', 'Status', ['Planned', 'Live', 'Ended']),
    ],
    status: { key: 'status' },
  },
  {
    key: 'reviews', label: 'Reviews', singular: 'Review', group: 'Marketing', icon: 'star', titleKey: 'customer', dateKey: 'date',
    description: 'What customers say and whether you replied.',
    fields: [
      date(),
      text('customer', 'Customer', { required: true }),
      num('rating', 'Rating', { unit: '/5', required: true, min: 1, max: 5 }),
      area('comment', 'Comment', { required: true, table: true }),
      area('reply', 'Your reply'),
      select('status', 'Status', ['New', 'Replied']),
    ],
    status: { key: 'status' },
  },
  invoicesModule('Finance'),
  paymentsModule('Finance'),
  expensesModule('Finance', ['Rent', 'Wages', 'Utilities', 'Transport', 'Marketing', 'Maintenance', 'Tax']),
  employeesModule('People', ['Counter', 'Stockroom', 'Delivery', 'Management', 'Accounts']),
  attendanceModule('People'),
];

const selling = ['sales', 'customers', 'deliveries', 'returns'];
const stock = ['products', 'suppliers', 'purchases', 'stock_adjustments'];
const finance = ['invoices', 'payments', 'expenses'];

export const retail: VerticalDef = {
  key: 'retail',
  name: 'Retail',
  groups: ['Selling', 'Stock', 'Marketing', 'Finance', 'People'],
  modules,
  invariants: (ctx) => shortfalls([
    ...ctx.rows('products').map((product): [number, string] => [
      stockOnHand({ ...ctx, editingId: undefined }, product),
      `Stock of ${product.name} would fall below zero.`,
    ]),
    ...invoiceBalances(ctx),
  ]),
  roles: [
    { slug: 'store-manager', name: 'Store manager', description: 'Runs selling, stock and staff. Can view finance.',
      permissions: ['*:view', '*:export', ...grant([...selling, ...stock, 'campaigns', 'reviews', 'attendance'], 'ceda')] },
    { slug: 'cashier', name: 'Cashier', description: 'Counter sales and customer returns requests.',
      permissions: [...grant(['sales', 'customers'], 'vc'), ...grant(['returns'], 'vc'), ...grant(['products'], 'v')] },
    { slug: 'stock-keeper', name: 'Stock keeper', description: 'Products, purchases and stock counts.',
      permissions: grant(stock, 'vcex') },
    { slug: 'delivery-coordinator', name: 'Delivery coordinator', description: 'Dispatches orders to customers.',
      permissions: [...grant(['deliveries'], 'vce'), ...grant(['sales', 'customers'], 'v')] },
    { slug: 'accountant', name: 'Accountant', description: 'Invoices, payments, expenses and financial reports.',
      permissions: [...grant(finance, 'vcedax'), ...grant(['sales', 'customers', 'purchases', 'suppliers', 'employees'], 'vx'), 'finance:view'] },
    { slug: 'hr-officer', name: 'HR officer', description: 'Employees and attendance.',
      permissions: grant(['employees', 'attendance'], 'vcedx') },
  ],
};
