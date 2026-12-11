'use client';

import React, { useState } from 'react';
import Link from '../lib/nav';
import { useSession } from '../session/session';
import { Badge, Empty, ErrorBanner, Loading, PageHead, useApi } from '../ui';
import { formatDate, formatNumber, todayISO } from '../lib/format';
import type { Row } from '../lib/types';

const STAGES = [
  { module: 'cutting', label: 'Cut' },
  { module: 'sewing', label: 'Sewn' },
  { module: 'finishing', label: 'Packed' },
  { module: 'shipments', label: 'Shipped' },
];

/** Every order with its progress through the floor. */
export function OrderTrackerPage() {
  const { can } = useSession();
  const load = (module: string) => (can(`${module}:view`) ? `/workspace/records/${module}` : null);
  const orders = useApi<{ rows: Row[] }>(load('orders'));
  const cutting = useApi<{ rows: Row[] }>(load('cutting'));
  const sewing = useApi<{ rows: Row[] }>(load('sewing'));
  const finishing = useApi<{ rows: Row[] }>(load('finishing'));
  const shipments = useApi<{ rows: Row[] }>(load('shipments'));
  const [showClosed, setShowClosed] = useState(false);

  if (!can('orders:view')) return <Empty title="You do not have access to orders" />;
  const sources: Record<string, typeof cutting> = { cutting, sewing, finishing, shipments };
  const stages = STAGES.filter((s) => can(`${s.module}:view`));
  const error = orders.error ?? stages.map((s) => sources[s.module].error).find(Boolean);
  if (error) return <ErrorBanner message={error.message} />;
  if (!orders.data || stages.some((s) => !sources[s.module].data)) return <Loading />;

  const list = orders.data.rows
    .filter((o) => showClosed || !['Completed', 'Cancelled'].includes(o.status))
    .sort((a, b) => a.ship_date.localeCompare(b.ship_date));

  return (
    <>
      <PageHead title="Order tracker" description="Nearest ship date first.">
        <label className="check"><input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> Include closed orders</label>
      </PageHead>
      {list.length === 0 ? <section className="panel"><Empty title="No open orders" /></section> : (
        <div className="stack">
          {list.map((order) => {
            const open = !['Completed', 'Cancelled'].includes(order.status);
            const days = Math.round((Date.parse(order.ship_date) - Date.parse(todayISO())) / 86_400_000);
            return (
              <section className="panel" key={order.id}>
                <div className="panel-head">
                  <div>
                    <h2><Link href={`/m/orders/${order.id}`}>{order.order_no}</Link> {order.item}</h2>
                    <p className="muted small">{order.customer}, style {order.style_no}, {formatNumber(order.quantity)} pcs, ship by {formatDate(order.ship_date)}</p>
                  </div>
                  <div className="row">
                    {open && <span className={`badge badge-${days < 0 ? 'bad' : days <= 7 ? 'warn' : 'ok'}`}>{days === 0 ? 'Ships today' : `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} ${days < 0 ? 'late' : 'left'}`}</span>}
                    <Badge value={order.status} />
                  </div>
                </div>
                <div className="panel-body stack-s">
                  {stages.map((stage) => {
                    const done = sources[stage.module].data!.rows.filter((r) => r.order_no === order.order_no).reduce((a, r) => a + r.quantity, 0);
                    const percent = Math.min(100, Math.round((done / order.quantity) * 100));
                    return (
                      <div className="progress" key={stage.module}>
                        <span>{stage.label}</span>
                        <span className="bar-track" role="progressbar" aria-label={`${stage.label} ${percent}%`} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
                          <i style={{ width: `${percent}%` }} />
                        </span>
                        <span className="num">{percent}%</span>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
