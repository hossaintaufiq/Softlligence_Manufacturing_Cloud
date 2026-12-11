'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Pencil, Printer } from 'lucide-react';
import type { Row } from '../lib/types';
import { formatDate, formatDateTime, formatMoney } from '../lib/format';
import { useSession } from '../session/session';
import { useModule } from '../shell/WorkspaceRoot';
import { Badge, Empty, ErrorBanner, Loading, PageHead, useApi } from '../ui';
import { RecordForm } from '../records/RecordForm';
import { DisplayValue } from '../records/display';

interface Detail {
  row: Row;
  trace: { module: string; label: string; records: { id: string; title: string; date?: string; status?: string; current: boolean }[] }[];
}

export function RecordPage() {
  const { module: key, id } = useParams<{ module: string; id: string }>();
  const module = useModule(key);
  const { can, tenant } = useSession();
  const { data, error, reload } = useApi<Detail>(module ? `/workspace/records/${key}/${id}` : null);
  const [editing, setEditing] = useState(false);

  if (!module) return <Empty title="Page not found" />;
  if (error) return <ErrorBanner message={error.message} onRetry={reload} />;
  if (!data) return <Loading />;

  const { row, trace } = data;
  const approved = module.status?.approval?.includes(row[module.status.key]);
  const editable = can(`${key}:edit`) && (!approved || can(`${key}:approve`));
  const lines = module.fields.find((f) => f.type === 'lines');

  return (
    <>
      <p style={{ marginBottom: 10 }}>
        <Link href={`/m/${key}`} className="row" style={{ display: 'inline-flex' }}><ArrowLeft size={16} /> {module.label}</Link>
      </p>
      <PageHead title={`${module.singular} ${row[module.titleKey]}`} description={`Added by ${row.createdBy} on ${formatDateTime(row.createdAt)}${row.updatedBy ? `, last changed by ${row.updatedBy}` : ''}`}>
        <button className="btn" onClick={() => window.print()}><Printer size={16} /> Print</button>
        {editable && <button className="btn btn-primary" onClick={() => setEditing(true)}><Pencil size={16} /> Edit</button>}
      </PageHead>

      <div className="split">
        <div className="stack">
          <section className="panel">
            <div className="panel-head"><h2>Details</h2></div>
            <dl className="panel-body facts">
              {module.fields.filter((f) => f.type !== 'lines').map((f) => (
                <div key={f.key}>
                  <dt>{f.label}</dt>
                  <dd><DisplayValue module={module} field={f} row={row} currency={tenant!.currency} /></dd>
                </div>
              ))}
            </dl>
          </section>
          {lines && (
            <section className="panel">
              <div className="panel-head"><h2>{lines.label}</h2></div>
              <div className="table-wrap">
                <table className="data">
                  <thead><tr><th><span>Product</span></th><th className="right"><span>Quantity</span></th><th className="right"><span>Price</span></th><th className="right"><span>Line total</span></th></tr></thead>
                  <tbody>
                    {(row[lines.key] ?? []).map((l: any, i: number) => (
                      <tr key={i}>
                        <td>{l.name}</td><td className="right">{l.qty}</td>
                        <td className="right">{formatMoney(l.price, tenant!.currency)}</td>
                        <td className="right">{formatMoney(l.price * l.qty, tenant!.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>

        <section className="panel">
          <div className="panel-head"><h2>Trace through the process</h2></div>
          <div className="panel-body">
            {trace.reduce((a, g) => a + g.records.length, 0) <= 1 ? (
              <p className="muted">No other records are linked to this one yet.</p>
            ) : (
              <ol className="trace">
                {trace.map((group) => (
                  <li key={group.module}>
                    <h3>{group.label}</h3>
                    <div className="chips">
                      {group.records.slice(0, 12).map((r) => (
                        <Link key={r.id} href={`/m/${group.module}/${r.id}`} className={`chip${r.current ? ' current' : ''}`} aria-current={r.current ? 'page' : undefined} title={formatDate(r.date)}>
                          {r.title}
                          {r.status && <Badge value={r.status} />}
                        </Link>
                      ))}
                      {group.records.length > 12 && <span className="muted small">and {group.records.length - 12} more</span>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>
      </div>

      {editing && <RecordForm module={module} row={row} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reload(); }} />}
    </>
  );
}
