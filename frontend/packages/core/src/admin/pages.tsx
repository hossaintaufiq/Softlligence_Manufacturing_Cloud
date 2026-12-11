'use client';

import React, { useState } from 'react';
import Link, { appPath } from '../lib/nav';
import { useParams } from 'next/navigation';
import { ArrowLeft, Download, Plus } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { PRODUCT_NAMES, type Product } from '../lib/config';
import { formatDateTime, formatNumber } from '../lib/format';
import { useSession } from '../session/session';
import { Badge, Confirm, Empty, ErrorBanner, Field, FormModal, Loading, Modal, PageHead, useApi, useToast } from '../ui';
import { BarList } from '../ui/charts';
import { AuditTable, type AuditEntry } from '../pages/Company';

interface Company { id: string; name: string; vertical: Product; plan: string; status: string; currency: string; users: number; records: number; createdAt: string }
interface AdminUser { id: string; name: string; email: string; roleId: string; roleName: string; tenantName: string | null; status: string; locked: boolean; lastLoginAt: string | null }

const PLANS = ['Starter', 'Growth', 'Enterprise'].map((p) => ({ value: p, label: p }));
const STATUS = [{ value: 'active', label: 'Active' }, { value: 'trial', label: 'Trial' }, { value: 'suspended', label: 'Suspended' }];

function Guarded<T>({ state, children }: { state: { data: T | null; error: ApiError | null; reload: () => void }; children: (data: T) => React.ReactNode }) {
  if (state.error) return <ErrorBanner message={state.error.message} onRetry={state.reload} />;
  return state.data ? <>{children(state.data)}</> : <Loading />;
}

/* ---------- overview ---------- */

interface Overview {
  companies: number; activeCompanies: number; users: number; liveSessions: number; records: number;
  byProduct: { label: string; value: number }[]; byPlan: { label: string; value: number }[];
  recent: AuditEntry[];
}

export function AdminOverviewPage() {
  const { can } = useSession();
  const state = useApi<Overview>('/platform/overview');
  return (
    <>
      <PageHead title="Platform overview">
        {can('backup:export') && <a className="btn" href="/api/platform/backup" download><Download size={16} /> Download backup</a>}
        <Link className="btn btn-primary" href="/companies">Manage companies</Link>
      </PageHead>
      <Guarded state={state}>
        {(d) => (
          <div className="stack">
            <div className="kpis">
              {([['Companies', d.companies], ['Active', d.activeCompanies], ['Company users', d.users], ['Signed in now', d.liveSessions], ['Business records', d.records]] as const).map(([label, value]) => (
                <div className="kpi" key={label}><span>{label}</span><b>{formatNumber(value)}</b></div>
              ))}
            </div>
            <div className="split">
              <section className="panel">
                <div className="panel-head"><h2>Recent activity</h2><Link href="/audit">Full log</Link></div>
                <ul className="alert-list">
                  {d.recent.map((e) => (
                    <li key={e.id} className="panel-body row-between" style={{ paddingBlock: 10 }}>
                      <span><b>{e.userName}</b> {e.action} {e.target}{e.detail ? `: ${e.detail}` : ''}</span>
                      <span className="muted small">{e.tenantName}, {formatDateTime(e.at)}</span>
                    </li>
                  ))}
                </ul>
              </section>
              <div className="stack">
                <section className="panel"><div className="panel-head"><h2>Companies by product</h2></div><div className="panel-body"><BarList items={d.byProduct} unit="count" currency="" /></div></section>
                <section className="panel"><div className="panel-head"><h2>Companies by plan</h2></div><div className="panel-body"><BarList items={d.byPlan} unit="count" currency="" /></div></section>
              </div>
            </div>
          </div>
        )}
      </Guarded>
    </>
  );
}

/* ---------- companies ---------- */

export function CompaniesPage() {
  const { can } = useSession();
  const toast = useToast();
  const state = useApi<{ tenants: Company[] }>('/platform/tenants');
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState('');

  return (
    <>
      <PageHead title="Companies" description="Every business using Steel, Garments or Retail.">
        {can('tenants:manage') && <button className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={16} /> New company</button>}
      </PageHead>
      <Guarded state={state}>
        {(d) => (
          <section className="panel">
            <div className="toolbar"><input className="input toolbar-search" type="search" placeholder="Filter by name" aria-label="Filter" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
            <div className="table-wrap">
              <table className="data cards">
                <thead><tr>{['Company', 'Product', 'Plan', 'Status', 'Users', 'Records'].map((h) => <th key={h}><span>{h}</span></th>)}</tr></thead>
                <tbody>
                  {d.tenants.filter((t) => t.name.toLowerCase().includes(query.toLowerCase())).map((t) => (
                    <tr key={t.id}>
                      <td data-label="Company"><Link href={`/companies/${t.id}`}>{t.name}</Link></td>
                      <td data-label="Product">{PRODUCT_NAMES[t.vertical]}</td>
                      <td data-label="Plan">{t.plan}</td>
                      <td data-label="Status"><Badge value={t.status} /></td>
                      <td data-label="Users">{t.users}</td>
                      <td data-label="Records">{formatNumber(t.records)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </Guarded>
      {creating && (
        <FormModal title="New company" submitLabel="Create company" onClose={() => setCreating(false)}
          initial={{ currency: 'BDT' }}
          fields={[
            { key: 'name', label: 'Company name', required: true },
            { key: 'vertical', label: 'Product', type: 'select', options: Object.entries(PRODUCT_NAMES).map(([value, label]) => ({ value, label })) },
            { key: 'plan', label: 'Plan', type: 'select', options: PLANS },
            { key: 'currency', label: 'Currency', required: true },
            { key: 'ownerName', label: "Owner's name", required: true },
            { key: 'ownerEmail', label: "Owner's email", type: 'email', required: true },
            { key: 'ownerPassword', label: 'Temporary password', type: 'password', required: true, help: 'At least 8 characters with a letter and a number.' },
          ]}
          onSubmit={async (values) => {
            await api('/platform/tenants', { method: 'POST', body: values });
            toast(`${values.name} created`);
            state.reload();
          }} />
      )}
    </>
  );
}

export function CompanyPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useSession();
  const toast = useToast();
  const state = useApi<{ tenant: Company; users: AdminUser[]; modules: { label: string; records: number }[] }>(`/platform/tenants/${id}`);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  return (
    <>
      <p style={{ marginBottom: 10 }}><Link href="/companies" className="row" style={{ display: 'inline-flex' }}><ArrowLeft size={16} /> Companies</Link></p>
      <Guarded state={state}>
        {({ tenant, users, modules }) => (
          <>
            <PageHead title={tenant.name} description={`${PRODUCT_NAMES[tenant.vertical]}, ${tenant.plan} plan`}>
              <Badge value={tenant.status} />
              {can('tenants:manage') && (
                <>
                  <button className="btn" onClick={() => setEditing(true)}>Edit plan and status</button>
                  <button className="btn btn-danger" onClick={() => setDeleting(true)}>Delete</button>
                </>
              )}
            </PageHead>
            <div className="split">
              <UserTable users={users} reload={state.reload} />
              <section className="panel">
                <div className="panel-head"><h2>Records by module</h2></div>
                <div className="panel-body"><BarList items={modules.map((m) => ({ label: m.label, value: m.records }))} unit="count" currency="" /></div>
              </section>
            </div>
            {editing && (
              <FormModal title="Edit company" submitLabel="Save changes" onClose={() => setEditing(false)}
                initial={{ name: tenant.name, plan: tenant.plan, status: tenant.status }}
                fields={[
                  { key: 'name', label: 'Company name' },
                  { key: 'plan', label: 'Plan', type: 'select', options: PLANS },
                  { key: 'status', label: 'Status', type: 'select', options: STATUS, help: 'Suspending signs everyone out immediately.' },
                ]}
                onSubmit={async (values) => {
                  await api(`/platform/tenants/${tenant.id}`, { method: 'PATCH', body: values });
                  toast('Company updated');
                  state.reload();
                }} />
            )}
            {deleting && <DeleteCompany company={tenant} onClose={() => setDeleting(false)} />}
          </>
        )}
      </Guarded>
    </>
  );
}

function DeleteCompany({ company, onClose }: { company: Company; onClose: () => void }) {
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  return (
    <Modal title="Delete company permanently" onClose={onClose}>
      <div className="modal-body stack">
        {error && <ErrorBanner message={error} />}
        <p>This removes {company.name}, its {company.users} users and {formatNumber(company.records)} records. It cannot be undone. Suspending is usually the better choice.</p>
        <Field label={`Type "${company.name}" to confirm`}>{(p) => <input {...p} className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} />}</Field>
      </div>
      <div className="modal-foot">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-danger" disabled={confirm !== company.name} onClick={async () => {
          try {
            await api(`/platform/tenants/${company.id}`, { method: 'DELETE', body: { confirm } });
            window.location.assign(appPath('/companies'));
          } catch (e) {
            setError((e as Error).message);
          }
        }}>Delete company</button>
      </div>
    </Modal>
  );
}

/* ---------- users ---------- */

function UserTable({ users, reload, showCompany }: { users: AdminUser[]; reload: () => void; showCompany?: boolean }) {
  const { can } = useSession();
  const toast = useToast();
  const [resetting, setResetting] = useState<AdminUser | null>(null);
  const [toggling, setToggling] = useState<AdminUser | null>(null);
  const [query, setQuery] = useState('');
  const manage = can('users:manage');
  const q = query.toLowerCase();

  return (
    <section className="panel">
      <div className="toolbar"><input className="input toolbar-search" type="search" placeholder="Filter users" aria-label="Filter users" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
      <div className="table-wrap">
        <table className="data cards">
          <thead><tr><th><span>Name</span></th><th><span>Email</span></th>{showCompany && <th><span>Company</span></th>}<th><span>Role</span></th><th><span>Status</span></th><th><span>Last sign-in</span></th>{manage && <th className="actions"><span className="sr-only">Actions</span></th>}</tr></thead>
          <tbody>
            {users.filter((u) => `${u.name} ${u.email} ${u.tenantName}`.toLowerCase().includes(q)).map((u) => (
              <tr key={u.id}>
                <td data-label="Name">{u.name}</td>
                <td data-label="Email">{u.email}</td>
                {showCompany && <td data-label="Company">{u.tenantName}</td>}
                <td data-label="Role">{u.roleName}</td>
                <td data-label="Status"><Badge value={u.locked ? 'Locked' : u.status} /></td>
                <td data-label="Last sign-in">{formatDateTime(u.lastLoginAt)}</td>
                {manage && (
                  <td className="actions right">
                    {u.locked && <button className="btn" onClick={async () => { await api(`/platform/users/${u.id}`, { method: 'PATCH', body: { unlock: true } }); toast('Account unlocked'); reload(); }}>Unlock</button>}{' '}
                    <button className="btn" onClick={() => setResetting(u)}>Reset password</button>{' '}
                    <button className="btn" onClick={() => setToggling(u)}>{u.status === 'active' ? 'Disable' : 'Enable'}</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {resetting && (
        <FormModal title={`Reset password for ${resetting.name}`} submitLabel="Reset password" onClose={() => setResetting(null)}
          fields={[{ key: 'password', label: 'New temporary password', type: 'password', required: true, help: 'At least 8 characters with a letter and a number.' }]}
          onSubmit={async (values) => {
            await api(`/platform/users/${resetting.id}`, { method: 'PATCH', body: values });
            toast('Password reset');
            reload();
          }} />
      )}
      {toggling && (
        <Confirm title={`${toggling.status === 'active' ? 'Disable' : 'Enable'} account?`}
          message={toggling.status === 'active' ? `${toggling.name} will be signed out and unable to sign in.` : `${toggling.name} will be able to sign in again.`}
          action={toggling.status === 'active' ? 'Disable' : 'Enable'} danger={toggling.status === 'active'} onClose={() => setToggling(null)}
          onConfirm={async () => {
            await api(`/platform/users/${toggling.id}`, { method: 'PATCH', body: { status: toggling.status === 'active' ? 'disabled' : 'active' } });
            toast('Account updated');
            reload();
          }} />
      )}
    </section>
  );
}

export function AdminUsersPage() {
  const state = useApi<{ users: AdminUser[] }>('/platform/users');
  return (
    <>
      <PageHead title="Users" description="Everyone with a company account. Roles are assigned inside each company." />
      <Guarded state={state}>{(d) => <UserTable users={d.users} reload={state.reload} showCompany />}</Guarded>
    </>
  );
}

/* ---------- sessions ---------- */

interface LiveSession { id: string; user: AdminUser; createdAt: number; expiresAt: number; ip: string; userAgent: string; current: boolean }

const device = (ua: string) => (/Mobile|Android|iPhone/i.test(ua) ? 'Phone' : /Mozilla/i.test(ua) ? 'Computer' : 'Other');

export function SessionsPage() {
  const { can } = useSession();
  const toast = useToast();
  const state = useApi<{ sessions: LiveSession[] }>('/platform/sessions');
  return (
    <>
      <PageHead title="Live sessions" description="Every signed-in device. Sessions end on their own after 30 minutes.">
        <button className="btn" onClick={state.reload}>Refresh</button>
      </PageHead>
      <Guarded state={state}>
        {(d) => (
          <section className="panel">
            {d.sessions.length === 0 ? <Empty title="Nobody is signed in" /> : (
              <div className="table-wrap">
                <table className="data cards">
                  <thead><tr>{['Person', 'Company', 'Device', 'Signed in', 'Ends'].map((h) => <th key={h}><span>{h}</span></th>)}<th className="actions"><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {d.sessions.map((s) => (
                      <tr key={s.id}>
                        <td data-label="Person">{s.user.name}</td>
                        <td data-label="Company">{s.user.tenantName ?? 'Platform'}</td>
                        <td data-label="Device">{device(s.userAgent)} {s.ip}</td>
                        <td data-label="Signed in">{formatDateTime(s.createdAt)}</td>
                        <td data-label="Ends">{formatDateTime(s.expiresAt)}</td>
                        <td className="actions right">
                          {s.current ? <span className="badge badge-info">This device</span> : can('users:manage') && (
                            <button className="btn btn-danger" onClick={async () => {
                              try {
                                await api(`/platform/sessions/${s.id}`, { method: 'DELETE' });
                                toast('Session ended');
                              } catch (e) {
                                toast((e as Error).message, true);
                              }
                              state.reload();
                            }}>End session</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </Guarded>
    </>
  );
}

/* ---------- platform staff ---------- */

export function StaffPage() {
  const { user } = useSession();
  const toast = useToast();
  const state = useApi<{ staff: AdminUser[]; roles: { id: string; name: string; description: string }[] }>('/platform/staff');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<AdminUser | null>(null);

  return (
    <>
      <PageHead title="Platform staff" description="Softlligence people who can use this console.">
        <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={16} /> Add staff</button>
      </PageHead>
      <Guarded state={state}>
        {(d) => {
          const roles = d.roles.map((r) => ({ value: r.id, label: r.name }));
          return (
            <div className="stack">
              <section className="panel">
                <div className="table-wrap">
                  <table className="data cards">
                    <thead><tr>{['Name', 'Email', 'Role', 'Status', 'Last sign-in'].map((h) => <th key={h}><span>{h}</span></th>)}<th className="actions"><span className="sr-only">Actions</span></th></tr></thead>
                    <tbody>
                      {d.staff.map((s) => (
                        <tr key={s.id}>
                          <td data-label="Name">{s.name}</td><td data-label="Email">{s.email}</td><td data-label="Role">{s.roleName}</td>
                          <td data-label="Status"><Badge value={s.status} /></td><td data-label="Last sign-in">{formatDateTime(s.lastLoginAt)}</td>
                          <td className="actions right">{s.id !== user.id && <button className="btn" onClick={() => setEditing(s)}>Edit</button>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="panel">
                <div className="panel-head"><h2>What each role can do</h2></div>
                <dl className="panel-body facts">{d.roles.map((r) => <div key={r.id}><dt>{r.name}</dt><dd>{r.description}</dd></div>)}</dl>
              </section>
              {adding && (
                <FormModal title="Add staff" submitLabel="Add staff" onClose={() => setAdding(false)}
                  fields={[
                    { key: 'name', label: 'Full name', required: true },
                    { key: 'email', label: 'Email', type: 'email', required: true },
                    { key: 'roleId', label: 'Role', type: 'select', options: roles },
                    { key: 'password', label: 'Temporary password', type: 'password', required: true },
                  ]}
                  onSubmit={async (values) => {
                    await api('/platform/staff', { method: 'POST', body: values });
                    toast('Staff member added');
                    state.reload();
                  }} />
              )}
              {editing && (
                <FormModal title={`Edit ${editing.name}`} submitLabel="Save changes" onClose={() => setEditing(null)}
                  initial={{ roleId: editing.roleId, status: editing.status }}
                  fields={[
                    { key: 'roleId', label: 'Role', type: 'select', options: roles },
                    { key: 'status', label: 'Status', type: 'select', options: [{ value: 'active', label: 'Active' }, { value: 'disabled', label: 'Disabled' }] },
                    { key: 'password', label: 'Reset password', type: 'password', help: 'Leave blank to keep the current one.' },
                  ]}
                  onSubmit={async ({ password, ...values }) => {
                    await api(`/platform/staff/${editing.id}`, { method: 'PATCH', body: password ? { ...values, password } : values });
                    toast('Changes saved');
                    state.reload();
                  }} />
              )}
            </div>
          );
        }}
      </Guarded>
    </>
  );
}

export function AdminAuditPage() {
  const state = useApi<{ entries: AuditEntry[] }>('/platform/audit');
  return (
    <>
      <PageHead title="Audit log" description="Activity across every company and the platform." />
      <Guarded state={state}>{(d) => <AuditTable entries={d.entries} showCompany />}</Guarded>
    </>
  );
}
