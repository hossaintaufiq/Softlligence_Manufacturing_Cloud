'use client';

import React, { useState } from 'react';
import Link from '../lib/nav';
import { Minus, Plus, Printer } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { formatMoney, todayISO } from '../lib/format';
import { useSession } from '../session/session';
import { Empty, ErrorBanner, Loading, PageHead, useApi, useToast } from '../ui';
import type { Option, Row } from '../lib/types';

const MODES = ['Cash', 'Card', 'Mobile banking'];

/** Counter screen: tap products, take payment, print the receipt. */
export function PosPage() {
  const { can, tenant } = useSession();
  const toast = useToast();
  const allowed = can('sales:create');
  const { data, error, reload } = useApi<{ options: Option[] }>(allowed ? '/workspace/records/sales/options/items' : null);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [query, setQuery] = useState('');
  const [customer, setCustomer] = useState('');
  const [discount, setDiscount] = useState('');
  const [mode, setMode] = useState(MODES[0]);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<Row | null>(null);

  if (!allowed) return <Empty title="Your role cannot make sales" />;
  const money = (v: number) => formatMoney(v, tenant!.currency);
  const products = data?.options ?? [];
  const find = (sku: string) => products.find((p) => p.value === sku)!;
  const lines = Object.entries(cart).filter(([sku]) => data && find(sku));
  const subtotal = lines.reduce((a, [sku, qty]) => a + (find(sku).price ?? 0) * qty, 0);
  const total = Math.max(subtotal - (Number(discount) || 0), 0);
  const visible = products.filter((p) => `${p.label} ${p.value}`.toLowerCase().includes(query.toLowerCase()));

  const setQty = (sku: string, qty: number) => {
    setReceipt(null);
    setCart((c) => {
      const next = { ...c };
      if (qty <= 0) delete next[sku];
      else next[sku] = Math.min(qty, find(sku).stock ?? 0);
      return next;
    });
  };

  const checkout = async () => {
    setBusy(true);
    setProblem('');
    try {
      const { row } = await api<{ row: Row }>('/workspace/records/sales', {
        method: 'POST',
        body: {
          date: todayISO(), customer: customer.trim() || 'Walk-in', payment_mode: mode, status: 'Paid',
          discount: Number(discount) || 0, items: lines.map(([sku, qty]) => ({ sku, qty })),
        },
      });
      setReceipt(row);
      setCart({});
      setCustomer('');
      setDiscount('');
      toast(`Sale ${row.invoice_no} saved`);
      reload();
    } catch (e) {
      setProblem((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead title="Point of sale" description="Tap a product to add it to the bill." />
      {error && <ErrorBanner message={error.message} onRetry={reload} />}
      {!data ? !error && <Loading /> : (
        <div className="pos">
          <div className="stack">
            <input className="input" type="search" placeholder="Find by name or SKU" aria-label="Find product" value={query} onChange={(e) => setQuery(e.target.value)} />
            {visible.length === 0 ? <Empty title="No products found" /> : (
              <div className="pos-grid">
                {visible.map((p) => {
                  const left = (p.stock ?? 0) - (cart[p.value] ?? 0);
                  return (
                    <button key={p.value} className="pos-item" disabled={left <= 0} onClick={() => setQty(p.value, (cart[p.value] ?? 0) + 1)}>
                      <b>{p.label}</b>
                      <span className="figure">{money(p.price ?? 0)}</span>
                      <span className="small muted">{left <= 0 ? 'Out of stock' : `${left} left`}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <section className="panel pos-cart" aria-label="Current bill">
            <div className="panel-head"><h2>Bill</h2>{lines.length > 0 && <button className="btn btn-quiet" onClick={() => setCart({})}>Clear</button>}</div>
            <div className="panel-body stack">
              {problem && <ErrorBanner message={problem} />}
              {receipt && lines.length === 0 && (
                <div className="banner banner-ok">
                  <span className="grow">Sale {receipt.invoice_no} saved, {money(receipt.amount)}.</span>
                  <Link className="btn" href={`/m/sales/${receipt.id}`}><Printer size={15} /> Receipt</Link>
                </div>
              )}
              {lines.length === 0 ? <p className="muted">The bill is empty.</p> : (
                <div>
                  {lines.map(([sku, qty]) => (
                    <div className="cart-line" key={sku}>
                      <span>{find(sku).label}</span>
                      <span className="qty">
                        <button onClick={() => setQty(sku, qty - 1)} aria-label={`One less ${find(sku).label}`}><Minus size={14} /></button>
                        <span>{qty}</span>
                        <button onClick={() => setQty(sku, qty + 1)} aria-label={`One more ${find(sku).label}`}><Plus size={14} /></button>
                      </span>
                      <span className="num">{money((find(sku).price ?? 0) * qty)}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="form-grid">
                <div className="field"><label htmlFor="pos-customer">Customer</label><input id="pos-customer" className="input" placeholder="Walk-in" value={customer} onChange={(e) => setCustomer(e.target.value)} /></div>
                <div className="field"><label htmlFor="pos-discount">Discount</label><input id="pos-discount" className="input" type="number" min={0} inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} /></div>
              </div>
              <div className="row" role="radiogroup" aria-label="Payment method">
                {MODES.map((m) => (
                  <button key={m} role="radio" aria-checked={mode === m} className={`btn grow${mode === m ? ' btn-primary' : ''}`} onClick={() => setMode(m)}>{m}</button>
                ))}
              </div>
              <div className="row-between"><span>Total</span><span className="figure" style={{ fontSize: 30 }}>{money(total)}</span></div>
              <button className="btn btn-primary btn-block" disabled={!lines.length || busy} onClick={checkout}>{busy ? 'Saving…' : 'Complete sale'}</button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
