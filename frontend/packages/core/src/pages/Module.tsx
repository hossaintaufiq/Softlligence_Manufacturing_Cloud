'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from '../lib/nav';
import { useParams } from 'next/navigation';
import { ArrowDown, ArrowUp, Download, Eye, Pencil, Plus, Printer, Trash2, Upload } from 'lucide-react';
import { api } from '../lib/api';
import type { ModuleMeta, Row } from '../lib/types';
import { downloadCsv, formatMoney, formatNumber } from '../lib/format';
import { useSession } from '../session/session';
import { useModule } from '../shell/WorkspaceRoot';
import { Confirm, Empty, ErrorBanner, Loading, PageHead, useApi, useToast } from '../ui';
import { RecordForm } from '../records/RecordForm';
import { ImportDialog } from '../records/ImportDialog';
import { DisplayValue, isNumeric, textValue } from '../records/display';

const PAGE_SIZE = 20;

export function ModulePage() {
  const { module: key } = useParams<{ module: string }>();
  const module = useModule(key);
  if (!module) return <Empty title="Page not found" />;
  return <ModuleTable key={module.key} module={module} />;
}

function ModuleTable({ module }: { module: ModuleMeta }) {
  const { can, tenant } = useSession();
  const toast = useToast();
  const { data, error, reload } = useApi<{ rows: Row[] }>(`/workspace/records/${module.key}`);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('new') && can(`${module.key}:create`)) {
      setEditing('new');
      window.history.replaceState(null, '', window.location.pathname);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [module.key]);

  const columns = useMemo(() => {
    // The identifying column goes first.
    const visible = module.fields.filter((f) => f.table);
    return [...visible.filter((f) => f.key === module.titleKey), ...visible.filter((f) => f.key !== module.titleKey)];
  }, [module]);
  const statusField = module.fields.find((f) => f.key === module.status?.key);

  const rows = useMemo(() => {
    let list = data?.rows ?? [];
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((r) => module.fields.some((f) => textValue(f, r).toLowerCase().includes(q)));
    if (status) list = list.filter((r) => r[module.status!.key] === status);
    if (module.dateKey && from) list = list.filter((r) => r[module.dateKey!] >= from);
    if (module.dateKey && to) list = list.filter((r) => r[module.dateKey!] <= to);
    if (sort) {
      list = [...list].sort((a, b) => {
        const x = a[sort.key], y = b[sort.key];
        return sort.dir * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), undefined, { numeric: true }));
      });
    }
    return list;
  }, [data, query, status, from, to, sort, module]);

  useEffect(() => setPage(0), [query, status, from, to]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const shown = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  // Totals make sense for quantities and money, not for rates, percentages or readings.
  const totals = columns.filter((f) => ['amount', 'balance', 'paid', 'cost', 'outstanding', 'units'].includes(f.key) || ['kg', 'pcs'].includes(f.unit ?? ''));

  const canEdit = (row: Row) =>
    can(`${module.key}:edit`) && (!module.status?.approval?.includes(row[module.status.key]) || can(`${module.key}:approve`));

  const exportRows = () => {
    const all = module.fields;
    downloadCsv(`${module.key}.csv`, all.map((f) => f.label), rows.map((r) => all.map((f) => textValue(f, r))));
  };

  return (
    <>
      <PageHead title={module.label} description={module.description}>
        {can(`${module.key}:create`) && !module.fields.some((f) => f.type === 'lines') && (
          <button className="btn" onClick={() => setImporting(true)}><Upload size={16} /> Import</button>
        )}
        {can(`${module.key}:export`) && (
          <>
            <button className="btn" onClick={exportRows} disabled={!rows.length}><Download size={16} /> Export</button>
            <button className="btn btn-icon" onClick={() => window.print()} aria-label="Print"><Printer size={16} /></button>
          </>
        )}
        {can(`${module.key}:create`) && (
          <button className="btn btn-primary" onClick={() => setEditing('new')}><Plus size={16} /> New {module.singular.toLowerCase()}</button>
        )}
      </PageHead>

      {error && <ErrorBanner message={error.message} onRetry={reload} />}
      <section className="panel">
        <div className="toolbar">
          <input className="input toolbar-search" type="search" placeholder={`Filter ${module.label.toLowerCase()}`} aria-label="Filter" value={query} onChange={(e) => setQuery(e.target.value)} />
          {statusField && (
            <select className="input" aria-label={statusField.label} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All: {statusField.label.toLowerCase()}</option>
              {statusField.options!.map((o) => <option key={o}>{o}</option>)}
            </select>
          )}
          {module.dateKey && (
            <>
              <label className="date-filter">From<input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
              <label className="date-filter">To<input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
            </>
          )}
        </div>

        {!data ? (
          !error && <Loading />
        ) : rows.length === 0 ? (
          <Empty title={data.rows.length ? 'No records match these filters' : `No ${module.label.toLowerCase()} yet`}>
            {data.rows.length ? (
              <button className="btn" onClick={() => { setQuery(''); setStatus(''); setFrom(''); setTo(''); }}>Clear filters</button>
            ) : can(`${module.key}:create`) ? (
              <button className="btn btn-primary" onClick={() => setEditing('new')}>Add the first {module.singular.toLowerCase()}</button>
            ) : null}
          </Empty>
        ) : (
          <>
            <div className="table-wrap">
              <table className="data cards">
                <thead>
                  <tr>
                    {columns.map((f) => (
                      <th key={f.key} className={isNumeric(f) ? 'right' : ''} aria-sort={sort?.key === f.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
                        <button onClick={() => setSort((s) => ({ key: f.key, dir: s?.key === f.key && s.dir === 1 ? -1 : 1 }))}>
                          {f.label}
                          {sort?.key === f.key && (sort.dir === 1 ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}
                        </button>
                      </th>
                    ))}
                    <th className="actions"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((row) => (
                    <tr key={row.id}>
                      {columns.map((f, i) => (
                        <td key={f.key} data-label={f.label} className={isNumeric(f) ? 'right' : ''}>
                          {i === 0 ? (
                            <Link href={`/m/${module.key}/${row.id}`}><DisplayValue module={module} field={f} row={row} currency={tenant!.currency} /></Link>
                          ) : (
                            <DisplayValue module={module} field={f} row={row} currency={tenant!.currency} />
                          )}
                        </td>
                      ))}
                      <td className="actions right">
                        <Link className="btn btn-quiet btn-icon" href={`/m/${module.key}/${row.id}`} aria-label={`Open ${row[module.titleKey]}`}><Eye size={16} /></Link>
                        {canEdit(row) && <button className="btn btn-quiet btn-icon" onClick={() => setEditing(row)} aria-label={`Edit ${row[module.titleKey]}`}><Pencil size={16} /></button>}
                        {can(`${module.key}:delete`) && <button className="btn btn-quiet btn-icon" onClick={() => setDeleting(row)} aria-label={`Delete ${row[module.titleKey]}`}><Trash2 size={16} /></button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
                {totals.length > 0 && (
                  <tfoot>
                    <tr>
                      {columns.map((f, i) => (
                        <td key={f.key} className={isNumeric(f) ? 'right' : ''}>
                          {totals.includes(f)
                            ? (f.type === 'money' ? formatMoney : formatNumber)(rows.reduce((a, r) => a + (Number(r[f.key]) || 0), 0), tenant!.currency)
                            : i === 0 ? 'Total' : ''}
                        </td>
                      ))}
                      <td className="actions" />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            <div className="pager">
              <span>{rows.length} record{rows.length === 1 ? '' : 's'}</span>
              {pages > 1 && (
                <span className="row">
                  <button className="btn" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button>
                  <span className="num">Page {current + 1} of {pages}</span>
                  <button className="btn" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next</button>
                </span>
              )}
            </div>
          </>
        )}
      </section>

      {editing && (
        <RecordForm module={module} row={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); reload(); }} />
      )}
      {importing && <ImportDialog module={module} onClose={() => setImporting(false)} onDone={() => { setImporting(false); reload(); }} />}
      {deleting && (
        <Confirm title={`Delete ${module.singular.toLowerCase()}?`} message={`${deleting[module.titleKey]} will be removed permanently.`} action="Delete"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await api(`/workspace/records/${module.key}/${deleting.id}`, { method: 'DELETE' });
            toast(`${module.singular} deleted`);
            reload();
          }} />
      )}
    </>
  );
}
