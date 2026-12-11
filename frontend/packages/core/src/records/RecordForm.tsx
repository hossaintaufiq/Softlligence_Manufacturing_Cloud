'use client';

import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { FieldMeta, ModuleMeta, Option, Row } from '../lib/types';
import { formatMoney, todayISO } from '../lib/format';
import { useSession } from '../session/session';
import { ErrorBanner, Field, Modal, useApi, useToast } from '../ui';

type Values = Record<string, any>;

function initialValues(module: ModuleMeta, row?: Row): Values {
  const values: Values = {};
  for (const f of module.fields) {
    if (f.computed) continue;
    if (row) values[f.key] = row[f.key] ?? (f.type === 'lines' ? [] : '');
    else if (f.type === 'lines') values[f.key] = [];
    else if (f.type === 'date') values[f.key] = f.required ? todayISO() : '';
    else values[f.key] = f.default ?? '';
  }
  return values;
}

export function RecordForm({ module, row, onClose, onSaved }: {
  module: ModuleMeta; row?: Row; onClose: () => void; onSaved: (row: Row) => void;
}) {
  const { can } = useSession();
  const toast = useToast();
  const [initial] = useState(() => initialValues(module, row));
  const [values, setValues] = useState<Values>(initial);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const approve = can(`${module.key}:approve`);

  const close = () => {
    if (JSON.stringify(values) !== JSON.stringify(initial) && !window.confirm('Discard your changes?')) return;
    onClose();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ row: Row }>(
        row ? `/workspace/records/${module.key}/${row.id}` : `/workspace/records/${module.key}`,
        { method: row ? 'PATCH' : 'POST', body: values },
      );
      toast(`${module.singular} ${row ? 'updated' : 'saved'}`);
      onSaved(result.row);
    } catch (err) {
      setError(err as ApiError);
      setBusy(false);
    }
  };

  return (
    <Modal title={row ? `Edit ${module.singular.toLowerCase()}` : `New ${module.singular.toLowerCase()}`} onClose={close}>
      <form onSubmit={submit} noValidate>
        <div className="modal-body stack">
          {error && <ErrorBanner message={error.message} />}
          <div className="form-grid">
            {module.fields.filter((f) => !f.computed).map((f) => {
              // Only approvers may choose a status that counts as approval.
              const options = f.options?.filter(
                (o) => approve || module.status?.key !== f.key || !module.status.approval?.includes(o) || o === row?.[f.key],
              );
              return (
                <Field key={f.key} label={f.unit ? `${f.label} (${f.unit})` : f.label} required={f.required && !f.auto}
                  help={f.help} error={error?.fields[f.key]} wide={f.type === 'textarea' || f.type === 'lines'}>
                  {(props) => (
                    <Control module={module} field={{ ...f, options }} props={props} value={values[f.key]}
                      onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))} />
                  )}
                </Field>
              );
            })}
          </div>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : row ? 'Save changes' : `Save ${module.singular.toLowerCase()}`}</button>
        </div>
      </form>
    </Modal>
  );
}

function Control({ module, field, props, value, onChange }: {
  module: ModuleMeta; field: FieldMeta; props: React.InputHTMLAttributes<HTMLInputElement>; value: any; onChange: (v: any) => void;
}) {
  if (field.type === 'lines') return <LineItems module={module} field={field} id={props.id!} value={value} onChange={onChange} />;
  if (field.type === 'ref') return <RefSelect module={module} field={field} props={props} value={value} onChange={onChange} />;
  if (field.type === 'select') {
    return (
      <select {...(props as object)} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {!field.required && <option value="">None</option>}
        {field.options!.map((o) => <option key={o}>{o}</option>)}
      </select>
    );
  }
  if (field.type === 'textarea') {
    return <textarea {...(props as object)} className="input" value={value} onChange={(e) => onChange(e.target.value)} />;
  }
  const numeric = field.type === 'number' || field.type === 'money';
  const type = numeric ? 'number' : field.type === 'date' ? 'date' : field.type === 'email' ? 'email' : field.type === 'phone' ? 'tel' : 'text';
  return (
    <input {...props} className="input" type={type} value={value} min={field.min} max={field.max}
      step={numeric ? 'any' : undefined} inputMode={numeric ? 'decimal' : undefined}
      placeholder={field.auto ? 'Automatic' : undefined} onChange={(e) => onChange(e.target.value)} />
  );
}

function RefSelect({ module, field, props, value, onChange }: {
  module: ModuleMeta; field: FieldMeta; props: React.InputHTMLAttributes<HTMLInputElement>; value: string; onChange: (v: string) => void;
}) {
  const { data } = useApi<{ options: Option[] }>(`/workspace/records/${module.key}/options/${field.key}`);
  const options = data?.options ?? [];
  return (
    <select {...(props as object)} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{!data ? 'Loading…' : options.length ? 'Select…' : 'Nothing to choose yet'}</option>
      {value && !options.some((o) => o.value === value) && <option value={value}>{value}</option>}
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

interface Line { sku: string; qty: number; price?: number; name?: string }

function LineItems({ module, field, id, value, onChange }: {
  module: ModuleMeta; field: FieldMeta; id: string; value: Line[]; onChange: (v: Line[]) => void;
}) {
  const { tenant } = useSession();
  const { data } = useApi<{ options: Option[] }>(`/workspace/records/${module.key}/options/${field.key}`);
  const options = data?.options ?? [];
  const price = (sku: string) => options.find((o) => o.value === sku)?.price ?? 0;
  const total = value.reduce((a, l) => a + price(l.sku) * Number(l.qty || 0), 0);
  const update = (i: number, patch: Partial<Line>) => onChange(value.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  return (
    <div className="stack-s">
      {value.map((line, i) => (
        <div className="row" key={i} style={{ flexWrap: 'nowrap' }}>
          <select className="input grow" aria-label={`Item ${i + 1}`} value={line.sku} onChange={(e) => update(i, { sku: e.target.value })}>
            <option value="">Select a product…</option>
            {options.map((o) => <option key={o.value} value={o.value}>{o.label} ({o.stock} in stock)</option>)}
          </select>
          <input className="input" style={{ width: 80 }} type="number" min={1} aria-label={`Quantity for item ${i + 1}`} value={line.qty} onChange={(e) => update(i, { qty: Number(e.target.value) })} />
          <button type="button" className="btn btn-icon" aria-label={`Remove item ${i + 1}`} onClick={() => onChange(value.filter((_, j) => j !== i))}>
            <Trash2 size={16} />
          </button>
        </div>
      ))}
      <div className="row-between">
        <button id={id} type="button" className="btn" onClick={() => onChange([...value, { sku: '', qty: 1 }])}>
          <Plus size={16} /> Add item
        </button>
        <span className="num"><span className="muted">Subtotal </span><b>{formatMoney(total, tenant!.currency)}</b></span>
      </div>
    </div>
  );
}
