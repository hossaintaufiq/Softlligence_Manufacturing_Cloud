'use client';

import React, { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { downloadCsv, formatDateTime, formatMoney, formatUnit } from '../lib/format';
import { useSession } from '../session/session';
import { Empty, ErrorBanner, Field, Loading, PageHead, useApi, useToast } from '../ui';
import { BarList } from '../ui/charts';

function NoAccess() {
  return <Empty title="You do not have access to this page">Ask your company owner if your role should include it.</Empty>;
}

/* ---------- financial reports ---------- */

interface Finance {
  monthly: { month: string; revenue: number; materials: number; operating: number; profit: number }[];
  ageing: { label: string; value: number }[];
  cash: { received: number; paidOut: number; receivable: number };
  monthlyPayroll: number;
  expensesByCategory: { label: string; value: number }[];
}

const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

export function FinancePage() {
  const { can, tenant } = useSession();
  const allowed = can('finance:view');
  const { data, error, reload } = useApi<Finance>(allowed ? '/workspace/finance' : null);
  if (!allowed) return <NoAccess />;
  const money = (v: number) => formatMoney(v, tenant!.currency);

  return (
    <>
      <PageHead title="Financial reports" description="Built from issued invoices, received materials, approved expenses and payments.">
        {data && (
          <>
            <button className="btn" onClick={() => downloadCsv('profit-by-month.csv', ['Month', 'Revenue', 'Materials', 'Operating expenses', 'Profit'], data.monthly.map((m) => [m.month, m.revenue, m.materials, m.operating, m.profit]))}>
              <Download size={16} /> Export
            </button>
            <button className="btn" onClick={() => window.print()}><Printer size={16} /> Print</button>
          </>
        )}
      </PageHead>
      {error && <ErrorBanner message={error.message} onRetry={reload} />}
      {!data && !error && <Loading />}
      {data && (
        <div className="stack">
          <div className="kpis">
            {[
              ['Owed to you', data.cash.receivable], ['Cash received', data.cash.received],
              ['Cash paid out', data.cash.paidOut], ['Monthly payroll', data.monthlyPayroll],
            ].map(([label, value]) => (
              <div className="kpi" key={label}><span>{label}</span><b>{formatUnit(value as number, 'money', tenant!.currency)}</b></div>
            ))}
          </div>
          <section className="panel">
            <div className="panel-head"><h2>Profit by month</h2><span className="muted small">Materials are counted in the month they arrive</span></div>
            <div className="table-wrap">
              <table className="data cards">
                <thead><tr>{['Month', 'Revenue', 'Materials', 'Operating expenses', 'Profit'].map((h, i) => <th key={h} className={i ? 'right' : ''}><span>{h}</span></th>)}</tr></thead>
                <tbody>
                  {[...data.monthly].reverse().map((m) => (
                    <tr key={m.month}>
                      <td data-label="Month">{monthName(m.month)}</td>
                      <td data-label="Revenue" className="right">{money(m.revenue)}</td>
                      <td data-label="Materials" className="right">{money(m.materials)}</td>
                      <td data-label="Operating expenses" className="right">{money(m.operating)}</td>
                      <td data-label="Profit" className="right" style={{ color: m.profit < 0 ? 'var(--bad)' : 'var(--ok)', fontWeight: 600 }}>{money(m.profit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <div className="split">
            <section className="panel">
              <div className="panel-head"><h2>Receivables by age</h2></div>
              <div className="panel-body"><BarList items={data.ageing} unit="money" currency={tenant!.currency} /></div>
            </section>
            <section className="panel">
              <div className="panel-head"><h2>Approved expenses by category</h2></div>
              <div className="panel-body">
                {data.expensesByCategory.length ? <BarList items={data.expensesByCategory} unit="money" currency={tenant!.currency} /> : <p className="muted">No approved expenses yet.</p>}
              </div>
            </section>
          </div>
        </div>
      )}
    </>
  );
}

/* ---------- activity log ---------- */

export interface AuditEntry { id: string; at: string; userName: string; action: string; target: string; detail?: string; tenantName?: string }

export function AuditTable({ entries, showCompany }: { entries: AuditEntry[]; showCompany?: boolean }) {
  const [query, setQuery] = useState('');
  const q = query.toLowerCase();
  const rows = entries.filter((e) => !q || `${e.userName} ${e.action} ${e.target} ${e.detail ?? ''} ${e.tenantName ?? ''}`.toLowerCase().includes(q));
  return (
    <section className="panel">
      <div className="toolbar">
        <input className="input toolbar-search" type="search" placeholder="Filter by person or action" aria-label="Filter" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {rows.length === 0 ? <Empty title="No activity to show" /> : (
        <div className="table-wrap">
          <table className="data cards">
            <thead><tr><th><span>When</span></th><th><span>Who</span></th>{showCompany && <th><span>Company</span></th>}<th><span>What happened</span></th></tr></thead>
            <tbody>
              {rows.slice(0, 200).map((e) => (
                <tr key={e.id}>
                  <td data-label="When">{formatDateTime(e.at)}</td>
                  <td data-label="Who">{e.userName}</td>
                  {showCompany && <td data-label="Company">{e.tenantName}</td>}
                  <td data-label="What happened">{`${e.action} ${e.target}`}{e.detail ? `: ${e.detail}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function ActivityPage() {
  const { can } = useSession();
  const allowed = can('audit:view');
  const { data, error, reload } = useApi<{ entries: AuditEntry[] }>(allowed ? '/workspace/audit' : null);
  if (!allowed) return <NoAccess />;
  return (
    <>
      <PageHead title="Activity log" description="Every sign-in and change in your company." />
      {error && <ErrorBanner message={error.message} onRetry={reload} />}
      {data ? <AuditTable entries={data.entries} /> : !error && <Loading />}
    </>
  );
}

/* ---------- company settings ---------- */

interface TenantSettings { name: string; address?: string; contactEmail?: string; currency: string; plan: string }

export function SettingsPage() {
  const { can } = useSession();
  const { data, error, reload } = useApi<{ tenant: TenantSettings }>('/workspace/settings');
  if (!can('settings:manage')) return <NoAccess />;
  return (
    <>
      <PageHead title="Company settings" />
      {error && <ErrorBanner message={error.message} onRetry={reload} />}
      {data ? <SettingsForm tenant={data.tenant} /> : !error && <Loading />}
    </>
  );
}

function SettingsForm({ tenant }: { tenant: TenantSettings }) {
  const toast = useToast();
  const [values, setValues] = useState({ name: tenant.name, address: tenant.address ?? '', contactEmail: tenant.contactEmail ?? '', currency: tenant.currency });
  const [error, setError] = useState('');
  const set = (key: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement>) => setValues({ ...values, [key]: e.target.value });

  return (
    <form className="panel" style={{ maxWidth: 720 }} onSubmit={async (e) => {
      e.preventDefault();
      setError('');
      try {
        await api('/workspace/settings', { method: 'PATCH', body: values });
        toast('Settings saved');
        window.setTimeout(() => window.location.reload(), 600);
      } catch (err) {
        setError((err as ApiError).message);
      }
    }}>
      <div className="panel-body stack">
        {error && <ErrorBanner message={error} />}
        <div className="form-grid">
          <Field label="Company name" required>{(p) => <input {...p} className="input" value={values.name} onChange={set('name')} />}</Field>
          <Field label="Contact email">{(p) => <input {...p} className="input" type="email" value={values.contactEmail} onChange={set('contactEmail')} />}</Field>
          <Field label="Currency" help="Three letter code, such as BDT or USD. Amounts are not converted.">
            {(p) => <input {...p} className="input" maxLength={3} value={values.currency} onChange={(e) => setValues({ ...values, currency: e.target.value.toUpperCase() })} />}
          </Field>
          <Field label="Address" wide>{(p) => <input {...p} className="input" value={values.address} onChange={set('address')} />}</Field>
        </div>
        <p className="muted small">Plan: {tenant.plan}. Contact Softlligence to change it.</p>
        <div><button className="btn btn-primary">Save settings</button></div>
      </div>
    </form>
  );
}

/* ---------- my account ---------- */

export function AccountPage() {
  const { user, tenant, portal } = useSession();
  const toast = useToast();
  const [values, setValues] = useState({ current: '', password: '', repeat: '' });
  const [error, setError] = useState<{ message: string; fields?: Record<string, string> } | null>(null);
  const set = (key: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement>) => setValues({ ...values, [key]: e.target.value });

  return (
    <>
      <PageHead title="My account" />
      <div className="stack" style={{ maxWidth: 720 }}>
        <section className="panel">
          <dl className="panel-body facts">
            <div><dt>Name</dt><dd>{user.name}</dd></div>
            <div><dt>Email</dt><dd>{user.email}</dd></div>
            <div><dt>Role</dt><dd>{user.roleName}</dd></div>
            {tenant && <div><dt>Company</dt><dd>{tenant.name}</dd></div>}
          </dl>
        </section>
        <form className="panel" onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          if (values.password !== values.repeat) {
            setError({ message: 'The new passwords do not match.', fields: { repeat: 'Does not match.' } });
            return;
          }
          try {
            await api('/auth/password', { method: 'POST', body: { current: values.current, password: values.password, portal } });
            setValues({ current: '', password: '', repeat: '' });
            toast('Password changed. Other devices were signed out.');
          } catch (err) {
            setError(err as ApiError);
          }
        }}>
          <div className="panel-head"><h2>Change password</h2></div>
          <div className="panel-body stack">
            {error && <ErrorBanner message={error.message} />}
            <div className="form-grid">
              <Field label="Current password" wide error={error?.fields?.current}>{(p) => <input {...p} className="input" type="password" autoComplete="current-password" value={values.current} onChange={set('current')} />}</Field>
              <Field label="New password" help="At least 8 characters, with a letter and a number." error={error?.fields?.password}>{(p) => <input {...p} className="input" type="password" autoComplete="new-password" value={values.password} onChange={set('password')} />}</Field>
              <Field label="Repeat new password" error={error?.fields?.repeat}>{(p) => <input {...p} className="input" type="password" autoComplete="new-password" value={values.repeat} onChange={set('repeat')} />}</Field>
            </div>
            <div><button className="btn btn-primary">Change password</button></div>
          </div>
        </form>
      </div>
    </>
  );
}
