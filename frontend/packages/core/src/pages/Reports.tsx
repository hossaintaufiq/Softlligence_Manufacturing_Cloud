'use client';

import React, { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import type { FieldMeta, ModuleMeta, Row } from '../lib/types';
import { downloadCsv, formatMoney, formatNumber, todayISO } from '../lib/format';
import { useSession } from '../session/session';
import { useMeta } from '../shell/WorkspaceRoot';
import { Empty, ErrorBanner, Field, Loading, PageHead, useApi } from '../ui';
import { DisplayValue, isNumeric, textValue } from '../records/display';

/** Adding these up is meaningful; rates, percentages and lab readings are not. */
const isSummable = (f: FieldMeta) =>
  ['amount', 'balance', 'paid', 'cost', 'units', 'outstanding', 'subtotal', 'discount', 'refund'].includes(f.key) ||
  ['kg', 'pcs', 'kWh', 'min'].includes(f.unit ?? '');

const monthStart = () => `${todayISO().slice(0, 8)}01`;
const daysBack = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

export function ReportsPage() {
  const { can } = useSession();
  const meta = useMeta();
  const sources = meta.modules.filter((m) => can(`${m.key}:export`));
  const [key, setKey] = useState(sources[0]?.key ?? '');
  const module = sources.find((m) => m.key === key);

  if (!module) return <Empty title="Your role cannot export reports">Ask your company owner for export access.</Empty>;

  return (
    <>
      <PageHead title="Report builder" description="Choose what to report on, pick the columns, then export or print." />
      <section className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-body">
          <div className="form-grid">
            <Field label="Report on">
              {(p) => (
                <select {...p} className="input" value={key} onChange={(e) => setKey(e.target.value)}>
                  {meta.groups.map((group) => {
                    const inGroup = sources.filter((m) => m.group === group);
                    return inGroup.length ? (
                      <optgroup key={group} label={group}>
                        {inGroup.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                      </optgroup>
                    ) : null;
                  })}
                </select>
              )}
            </Field>
          </div>
        </div>
      </section>
      <Report key={module.key} module={module} />
    </>
  );
}

function Report({ module }: { module: ModuleMeta }) {
  const { tenant } = useSession();
  const { data, error, reload } = useApi<{ rows: Row[] }>(`/workspace/records/${module.key}`);
  const [chosen, setChosen] = useState(() => new Set(module.fields.filter((f) => f.table).map((f) => f.key)));
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [groupBy, setGroupBy] = useState('');
  const columns = module.fields.filter((f) => chosen.has(f.key));
  const groupable = module.fields.filter((f) => f.type === 'select' || f.type === 'ref' || ['customer', 'party'].includes(f.key));
  const groupField = module.fields.find((f) => f.key === groupBy);
  const sums = module.fields.filter(isSummable);

  const rows = useMemo(() => {
    let list = data?.rows ?? [];
    if (module.dateKey && from) list = list.filter((r) => r[module.dateKey!] >= from);
    if (module.dateKey && to) list = list.filter((r) => r[module.dateKey!] <= to);
    return list;
  }, [data, from, to, module]);

  const groups = useMemo(() => {
    if (!groupField) return [];
    const map = new Map<string, Row[]>();
    for (const row of rows) {
      const label = String(row[groupField.key] || 'Not set');
      map.set(label, [...(map.get(label) ?? []), row]);
    }
    return [...map].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
  }, [rows, groupField]);

  const sum = (list: Row[], f: FieldMeta) => list.reduce((a, r) => a + (Number(r[f.key]) || 0), 0);
  const show = (value: number, f: FieldMeta) =>
    f.type === 'money' ? formatMoney(value, tenant!.currency) : `${formatNumber(value)}${f.unit ? ` ${f.unit}` : ''}`;

  const exportCsv = () => {
    const name = `${module.key}-report-${todayISO()}.csv`;
    if (groupField) {
      downloadCsv(name, [groupField.label, 'Records', ...sums.map((f) => f.label)],
        groups.map(([label, list]) => [label, list.length, ...sums.map((f) => sum(list, f))]));
    } else {
      downloadCsv(name, columns.map((f) => f.label), rows.map((r) => columns.map((f) => textValue(f, r))));
    }
  };

  const setRange = (start: string, end: string) => { setFrom(start); setTo(end); };

  return (
    <div className="stack">
      <section className="panel">
        <div className="panel-body stack">
          <div className="form-grid">
            {module.dateKey && (
              <>
                <Field label="From">{(p) => <input {...p} className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
                <Field label="To">{(p) => <input {...p} className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />}</Field>
              </>
            )}
            {groupable.length > 0 && (
              <Field label="Group by">
                {(p) => (
                  <select {...p} className="input" value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
                    <option value="">No grouping, list every record</option>
                    {groupable.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                  </select>
                )}
              </Field>
            )}
          </div>
          {module.dateKey && (
            <div className="row">
              <button className="btn" onClick={() => setRange(todayISO(), todayISO())}>Today</button>
              <button className="btn" onClick={() => setRange(daysBack(6), todayISO())}>Last 7 days</button>
              <button className="btn" onClick={() => setRange(monthStart(), todayISO())}>This month</button>
              <button className="btn" onClick={() => setRange('', '')}>All time</button>
            </div>
          )}
          {!groupField && (
            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="label" style={{ marginBottom: 8 }}>Columns</legend>
              <div className="row" style={{ columnGap: 18 }}>
                {module.fields.map((f) => (
                  <label className="check" key={f.key}>
                    <input type="checkbox" checked={chosen.has(f.key)} onChange={() => {
                      const next = new Set(chosen);
                      if (next.has(f.key)) next.delete(f.key);
                      else next.add(f.key);
                      setChosen(next);
                    }} />
                    {f.label}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </div>
      </section>

      {error && <ErrorBanner message={error.message} onRetry={reload} />}
      <section className="panel">
        <div className="panel-head">
          <h2>{module.label}: {rows.length} record{rows.length === 1 ? '' : 's'}</h2>
          <div className="row">
            <button className="btn" onClick={() => window.print()} disabled={!rows.length}><Printer size={16} /> Print</button>
            <button className="btn btn-primary" onClick={exportCsv} disabled={!rows.length || (!groupField && !columns.length)}><Download size={16} /> Export CSV</button>
          </div>
        </div>
        {!data ? !error && <Loading /> : rows.length === 0 ? <Empty title="No records in this period" /> : groupField ? (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th><span>{groupField.label}</span></th><th className="right"><span>Records</span></th>{sums.map((f) => <th key={f.key} className="right"><span>{f.label}</span></th>)}</tr></thead>
              <tbody>
                {groups.map(([label, list]) => (
                  <tr key={label}><td>{label}</td><td className="right">{list.length}</td>{sums.map((f) => <td key={f.key} className="right">{show(sum(list, f), f)}</td>)}</tr>
                ))}
              </tbody>
              <tfoot><tr><td>Total</td><td className="right">{rows.length}</td>{sums.map((f) => <td key={f.key} className="right">{show(sum(rows, f), f)}</td>)}</tr></tfoot>
            </table>
          </div>
        ) : columns.length === 0 ? <Empty title="Pick at least one column" /> : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr>{columns.map((f) => <th key={f.key} className={isNumeric(f) ? 'right' : ''}><span>{f.label}</span></th>)}</tr></thead>
              <tbody>
                {rows.slice(0, 500).map((row) => (
                  <tr key={row.id}>{columns.map((f) => <td key={f.key} className={isNumeric(f) ? 'right' : ''}><DisplayValue module={module} field={f} row={row} currency={tenant!.currency} /></td>)}</tr>
                ))}
              </tbody>
              {columns.some(isSummable) && (
                <tfoot><tr>{columns.map((f, i) => <td key={f.key} className={isNumeric(f) ? 'right' : ''}>{isSummable(f) ? show(sum(rows, f), f) : i === 0 ? 'Total' : ''}</td>)}</tr></tfoot>
              )}
            </table>
          </div>
        )}
        {rows.length > 500 && !groupField && <p className="pager">Showing the first 500. Export to get all {rows.length}.</p>}
      </section>
    </div>
  );
}
