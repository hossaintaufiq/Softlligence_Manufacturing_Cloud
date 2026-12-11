export type Unit = 'money' | 'kg' | 'pcs' | 'count' | 'pct';

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

export const formatNumber = (v: unknown) => number.format(Number(v) || 0);
export const formatCompact = (v: number) => (Math.abs(v) >= 10_000 ? compact.format(v) : number.format(Math.round(v * 10) / 10));
export const formatMoney = (v: unknown, currency: string) => `${currency} ${number.format(Number(v) || 0)}`;

/** Short form for dashboards: tonnes for weight, compact for money. */
export function formatUnit(value: number, unit: Unit, currency: string): string {
  if (unit === 'money') return `${currency} ${formatCompact(value)}`;
  if (unit === 'kg') return Math.abs(value) >= 1000 ? `${formatCompact(value / 1000)} t` : `${formatNumber(value)} kg`;
  if (unit === 'pct') return `${formatNumber(value)}%`;
  if (unit === 'pcs') return `${formatCompact(value)} pcs`;
  return formatNumber(value);
}

export function formatDate(value: unknown): string {
  if (!value) return '';
  const date = new Date(String(value).length === 10 ? `${value}T00:00:00` : String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTime(value: string | number | null | undefined): string {
  if (!value) return 'Never';
  return new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export const todayISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

const OK = ['Active', 'Paid', 'Passed', 'Approved', 'Delivered', 'Completed', 'Done', 'Present', 'Resolved', 'Sufficient', 'Received', 'Realised', 'Returned', 'Replied', 'Confirmed', 'Accepted', 'Shipped', 'Issued', 'active'];
const BAD = ['Rejected', 'Overdue', 'Cancelled', 'Declined', 'Absent', 'Failed', 'Out of stock', 'Expired', 'Refunded', 'suspended', 'disabled', 'Left'];
const WARN = ['Pending', 'Unpaid', 'Part paid', 'Open', 'Reorder', 'Draft', 'Requested', 'Due', 'Late', 'On hold', 'New', 'trial', 'Enquiry', 'Leave', 'On leave'];

export const statusTone = (value: string) =>
  OK.includes(value) ? 'ok' : BAD.includes(value) ? 'bad' : WARN.includes(value) ? 'warn' : 'info';

/** Spreadsheet-safe CSV download. Leading =+-@ are neutralised to stop formula injection. */
export function downloadCsv(filename: string, header: string[], rows: unknown[][]) {
  const cell = (v: unknown) => {
    let s = String(v ?? '');
    if (/^[=+\-@]/.test(s) && Number.isNaN(Number(s))) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const csv = [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
