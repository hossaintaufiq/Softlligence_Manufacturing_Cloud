'use client';

import React from 'react';
import { useSession } from '../session/session';
import { Empty, ErrorBanner, Loading, PageHead, useApi } from '../ui';
import { BarList } from '../ui/charts';
import { formatUnit } from '../lib/format';
import type { Row } from '../lib/types';

const total = (rows: Row[], key: string) => rows.reduce((a, r) => a + (Number(r[key]) || 0), 0);

/** Where the metal is right now: yard, billet bay and finished rod by size. */
export function SteelStockPage() {
  const { can, tenant } = useSession();
  const load = (module: string) => (can(`${module}:view`) ? `/workspace/records/${module}` : null);
  const receipts = useApi<{ rows: Row[] }>(load('scrap_receipts'));
  const heats = useApi<{ rows: Row[] }>(load('heats'));
  const billets = useApi<{ rows: Row[] }>(load('billets'));
  const rolling = useApi<{ rows: Row[] }>(load('rolling'));
  const dispatches = useApi<{ rows: Row[] }>(load('dispatches'));
  const orders = useApi<{ rows: Row[] }>(load('sales_orders'));

  const sources = [receipts, heats, billets, rolling, dispatches, orders];
  if (!['scrap_receipts', 'heats', 'billets', 'rolling', 'dispatches', 'sales_orders'].every((m) => can(`${m}:view`))) {
    return <Empty title="Stock position needs wider access">Your role must be able to view receipts, production, orders and dispatches.</Empty>;
  }
  const error = sources.find((s) => s.error)?.error;
  if (error) return <ErrorBanner message={error.message} />;
  if (sources.some((s) => !s.data)) return <Loading />;

  const rows = (s: typeof receipts) => s.data!.rows;
  const scrap = total(rows(receipts), 'net_kg') - total(rows(heats), 'scrap_kg');
  const billet = total(rows(billets), 'output_kg') - total(rows(rolling), 'billet_kg');
  const sizeOfOrder = new Map(rows(orders).map((o) => [o.order_no, o.rod_size]));
  const sizes = [...new Set([...rows(rolling).map((r) => r.rod_size), ...rows(orders).map((o) => o.rod_size)])].sort((a, b) => parseInt(a) - parseInt(b));
  const bySize = sizes.map((size) => {
    const made = total(rows(rolling).filter((r) => r.rod_size === size), 'rod_kg');
    const shipped = total(rows(dispatches).filter((d) => sizeOfOrder.get(d.order_no) === size), 'quantity_kg');
    const promised = rows(orders)
      .filter((o) => o.rod_size === size && o.status === 'Confirmed')
      .reduce((a, o) => a + Math.max(o.quantity_kg - o.dispatched_kg, 0), 0);
    return { size, onHand: made - shipped, promised, free: made - shipped - promised };
  });
  const finished = bySize.reduce((a, s) => a + s.onHand, 0);
  const weight = (v: number) => formatUnit(v, 'kg', tenant!.currency);

  return (
    <>
      <PageHead title="Stock position" description="Calculated live from receipts, production and dispatches." />
      <div className="stack">
        <div className="kpis">
          <div className="kpi"><span>Scrap in yard</span><b>{weight(scrap)}</b></div>
          <div className="kpi"><span>Billets waiting to roll</span><b>{weight(billet)}</b></div>
          <div className="kpi"><span>Finished rebar</span><b>{weight(finished)}</b></div>
        </div>
        <div className="split">
          <section className="panel">
            <div className="panel-head"><h2>Rebar by size</h2></div>
            <div className="table-wrap">
              <table className="data cards">
                <thead><tr><th><span>Size</span></th><th className="right"><span>In stock</span></th><th className="right"><span>Promised to orders</span></th><th className="right"><span>Free to sell</span></th></tr></thead>
                <tbody>
                  {bySize.map((s) => (
                    <tr key={s.size}>
                      <td data-label="Size">{s.size}</td>
                      <td data-label="In stock" className="right">{weight(s.onHand)}</td>
                      <td data-label="Promised to orders" className="right">{weight(s.promised)}</td>
                      <td data-label="Free to sell" className="right" style={s.free < 0 ? { color: 'var(--bad)', fontWeight: 600 } : undefined}>
                        {s.free < 0 ? `Short ${weight(-s.free)}` : weight(s.free)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="panel">
            <div className="panel-head"><h2>Where the metal is</h2></div>
            <div className="panel-body">
              <BarList unit="kg" currency={tenant!.currency} items={[{ label: 'Scrap yard', value: scrap }, { label: 'Billet bay', value: billet }, { label: 'Finished yard', value: finished }]} />
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
