import type { Field, ModuleDef, RuleContext } from './types';
import type { Row } from '../core/types';

type Extra = Partial<Field>;
const make = (type: Field['type']) => (key: string, label: string, extra: Extra = {}): Field => ({
  key, label, type, table: true, ...extra,
});

export const text = make('text');
export const num = make('number');
export const money = make('money');
export const date = (key = 'date', label = 'Date', extra: Extra = {}) => make('date')(key, label, { required: true, ...extra });
export const area = (key: string, label: string, extra: Extra = {}) => make('textarea')(key, label, { table: false, ...extra });
export const email = make('email');
export const phone = make('phone');
export const select = (key: string, label: string, options: string[], extra: Extra = {}) =>
  make('select')(key, label, { options, required: true, default: options[0], ...extra });
export const ref = (key: string, label: string, module: string, refKey: string, extra: Extra = {}) =>
  make('ref')(key, label, { ref: { module, key: refKey }, required: true, ...extra });
export const docNo = (key: string, label: string, prefix: string) =>
  make('text')(key, label, { auto: prefix, unique: true, help: 'Leave blank to number automatically.' });

export const round = (v: number, places = 2) => Math.round(v * 10 ** places) / 10 ** places;
export const n = (v: unknown) => Number(v) || 0;
export const pct = (part: number, whole: number) => (whole > 0 ? round((part / whole) * 100) : 0);
export const today = () => new Date().toISOString().slice(0, 10);

/** Reject a quantity that would exceed what is available upstream. */
export function within(field: string, requested: number, available: number, what: string, unit = '') {
  if (requested > available + 1e-6) {
    return { [field]: `Only ${round(Math.max(available, 0)).toLocaleString('en-US')}${unit} ${what}.` };
  }
}

const all = () => true;

/** Collects the messages for every balance that is below zero. */
export function shortfalls(checks: [number, string][]): string[] {
  return checks.filter(([balance]) => balance < -1e-6).map(([, message]) => message);
}

/** An invoice can never be worth less than what has been paid against it. */
export function invoiceBalances(ctx: RuleContext): [number, string][] {
  return ctx.rows('invoices').map((inv) => [
    n(inv.amount) - ctx.sum('payments', 'amount', (p) => p.direction === 'Received' && p.invoice_no === inv.invoice_no),
    `Payments against ${inv.invoice_no} would exceed its amount.`,
  ]);
}

export const total = (ctx: RuleContext, module: string, field: string, where: (r: Row) => boolean = all) =>
  ctx.sum(module, field, where);

/* ---------- modules shared by every vertical ---------- */

export const suppliersModule = (group: string): ModuleDef => ({
  key: 'suppliers', label: 'Suppliers', singular: 'Supplier', group, icon: 'truck', titleKey: 'name', master: true,
  description: 'Who you buy from.',
  fields: [
    text('name', 'Supplier name', { required: true, unique: true }),
    text('contact_person', 'Contact person'),
    phone('phone', 'Phone'),
    email('email', 'Email', { table: false }),
    area('address', 'Address'),
    select('status', 'Status', ['Active', 'On hold']),
  ],
  status: { key: 'status' },
});

export const customersModule = (group: string, label = 'Customers', singular = 'Customer'): ModuleDef => ({
  key: 'customers', label, singular, group, icon: 'building', titleKey: 'name', master: true,
  description: 'Accounts you sell to, with credit terms and outstanding balance.',
  fields: [
    text('name', `${singular} name`, { required: true, unique: true }),
    text('contact_person', 'Contact person'),
    phone('phone', 'Phone'),
    email('email', 'Email', { table: false }),
    area('address', 'Address'),
    money('credit_limit', 'Credit limit', { min: 0, table: false }),
    money('outstanding', 'Outstanding', { computed: true }),
  ],
  derive: (row, ctx) => {
    const billed = ctx.sum('invoices', 'amount', (r) => r.customer === row.name && r.status === 'Issued');
    const paid = ctx.sum('payments', 'amount', (r) => r.direction === 'Received' && r.party === row.name);
    return { outstanding: round(billed - paid) };
  },
});

/** Paid and balance come from the payment records that cite the invoice. */
function invoiceDerive(row: Row, ctx: RuleContext) {
  const paid = ctx.sum('payments', 'amount', (p) => p.direction === 'Received' && p.invoice_no === row.invoice_no);
  const balance = row.status === 'Cancelled' ? 0 : round(n(row.amount) - paid);
  let payment_status = 'Unpaid';
  if (row.status === 'Cancelled') payment_status = 'Cancelled';
  else if (row.status === 'Draft') payment_status = 'Draft';
  else if (balance <= 0) payment_status = 'Paid';
  else if (row.due_date && row.due_date < today()) payment_status = 'Overdue';
  else if (paid > 0) payment_status = 'Part paid';
  return { paid: round(paid), balance, payment_status };
}

export const invoicesModule = (group: string, extra: Field[] = []): ModuleDef => ({
  key: 'invoices', label: 'Invoices', singular: 'Invoice', group, icon: 'receipt', titleKey: 'invoice_no', dateKey: 'date',
  description: 'Bills raised to customers and what is still owed.',
  fields: [
    docNo('invoice_no', 'Invoice no.', 'INV'),
    date(),
    ref('customer', 'Customer', 'customers', 'name'),
    ...extra,
    money('amount', 'Amount', { required: true, min: 0.01 }),
    date('due_date', 'Due date'),
    money('paid', 'Paid', { computed: true }),
    money('balance', 'Balance', { computed: true }),
    text('payment_status', 'Payment', { computed: true }),
    select('status', 'Document status', ['Draft', 'Issued', 'Cancelled'], { default: 'Issued', table: false }),
  ],
  status: { key: 'status', approval: ['Cancelled'] },
  derive: invoiceDerive,
});

export const paymentsModule = (group: string): ModuleDef => ({
  key: 'payments', label: 'Payments', singular: 'Payment', group, icon: 'wallet', titleKey: 'voucher_no', dateKey: 'date',
  description: 'Money received from customers and paid to suppliers.',
  fields: [
    docNo('voucher_no', 'Voucher no.', 'PAY'),
    date(),
    select('direction', 'Direction', ['Received', 'Paid out']),
    text('party', 'Customer or supplier', { required: true }),
    ref('invoice_no', 'Against invoice', 'invoices', 'invoice_no', { required: false }),
    money('amount', 'Amount', { required: true, min: 0.01 }),
    select('method', 'Method', ['Bank transfer', 'Cash', 'Cheque', 'Letter of credit', 'Mobile banking', 'Card']),
    area('notes', 'Notes'),
  ],
  validate: (d, ctx) => {
    if (!d.invoice_no) return;
    if (d.direction !== 'Received') return { invoice_no: 'Only received payments can settle a customer invoice.' };
    const inv = ctx.find('invoices', 'invoice_no', d.invoice_no);
    if (!inv) return;
    if (inv.status !== 'Issued') return { invoice_no: 'This invoice is not open for payment.' };
    if (inv.customer !== d.party) return { party: `Invoice ${d.invoice_no} belongs to ${inv.customer}.` };
    const paid = ctx.sum('payments', 'amount', (p) => p.direction === 'Received' && p.invoice_no === d.invoice_no);
    return within('amount', n(d.amount), n(inv.amount) - paid, 'is still due on this invoice');
  },
});

export const expensesModule = (group: string, categories: string[]): ModuleDef => ({
  key: 'expenses', label: 'Expenses', singular: 'Expense', group, icon: 'coins', titleKey: 'voucher_no', dateKey: 'date',
  description: 'Operating costs. Only approved expenses count in profit.',
  fields: [
    docNo('voucher_no', 'Voucher no.', 'EXP'),
    date(),
    select('category', 'Category', categories),
    money('amount', 'Amount', { required: true, min: 0.01 }),
    select('method', 'Paid by', ['Cash', 'Bank transfer', 'Cheque', 'Mobile banking']),
    area('remarks', 'Remarks'),
    select('status', 'Approval', ['Pending', 'Approved', 'Rejected']),
  ],
  status: { key: 'status', approval: ['Approved', 'Rejected'] },
});

export const employeesModule = (group: string, departments: string[]): ModuleDef => ({
  key: 'employees', label: 'Employees', singular: 'Employee', group, icon: 'users', titleKey: 'name', master: true,
  description: 'Staff records and monthly pay.',
  fields: [
    docNo('code', 'Employee ID', 'EMP'),
    text('name', 'Full name', { required: true, unique: true }),
    select('department', 'Department', departments),
    text('designation', 'Designation', { required: true }),
    phone('phone', 'Phone'),
    date('joined_on', 'Joined on', { table: false, required: false }),
    money('salary', 'Monthly salary', { required: true, min: 0 }),
    select('status', 'Status', ['Active', 'On leave', 'Left']),
  ],
  status: { key: 'status' },
});

export const attendanceModule = (group: string): ModuleDef => ({
  key: 'attendance', label: 'Attendance', singular: 'Attendance entry', group, icon: 'calendar', titleKey: 'employee', dateKey: 'date',
  description: 'Daily presence and overtime.',
  master: true,
  fields: [
    date(),
    ref('employee', 'Employee', 'employees', 'name'),
    select('shift', 'Shift', ['General', 'A', 'B', 'C']),
    select('status', 'Status', ['Present', 'Absent', 'Leave', 'Late']),
    num('overtime_hours', 'Overtime', { unit: 'h', min: 0, max: 16, default: 0 }),
  ],
  status: { key: 'status' },
  validate: (d, ctx) => {
    const clash = ctx.rows('attendance').some(
      (r) => r.id !== ctx.editingId && r.employee === d.employee && r.date === d.date,
    );
    if (clash) return { employee: 'Attendance is already recorded for this person on this date.' };
  },
});

/**
 * Builds permission strings from a module list and action letters:
 * v view, c create, e edit, d delete, a approve, x export.
 */
const letters: Record<string, string> = { v: 'view', c: 'create', e: 'edit', d: 'delete', a: 'approve', x: 'export' };
export function grant(modules: string[], actions: string): string[] {
  return modules.flatMap((m) => [...actions].map((a) => `${m}:${letters[a]}`));
}
