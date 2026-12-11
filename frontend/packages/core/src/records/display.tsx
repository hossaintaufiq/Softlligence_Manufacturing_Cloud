import React from 'react';
import type { FieldMeta, ModuleMeta, Row } from '../lib/types';
import { formatDate, formatMoney, formatNumber } from '../lib/format';
import { Badge } from '../ui';

export const isNumeric = (f: FieldMeta) => f.type === 'number' || f.type === 'money';

const isBadge = (module: ModuleMeta, f: FieldMeta) =>
  module.status?.key === f.key || f.key === 'payment_status' || f.key === 'stock_state';

/** Plain text form, used for search, export and sorting labels. */
export function textValue(field: FieldMeta, row: Row): string {
  const value = row[field.key];
  if (field.type === 'lines') return (value ?? []).map((l: any) => `${l.qty} x ${l.name}`).join(', ');
  return String(value ?? '');
}

export function DisplayValue({ module, field, row, currency }: { module: ModuleMeta; field: FieldMeta; row: Row; currency: string }) {
  const value = row[field.key];
  if (value === '' || value === undefined || value === null) return <span className="muted">Not set</span>;
  if (isBadge(module, field)) return <Badge value={String(value)} />;
  if (field.type === 'money') return <>{formatMoney(value, currency)}</>;
  if (field.type === 'number') return <>{formatNumber(value)}{field.unit ? ` ${field.unit}` : ''}</>;
  if (field.type === 'date') return <>{formatDate(value)}</>;
  return <>{textValue(field, row)}</>;
}
