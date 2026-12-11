'use client';

import React, { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { useSession } from '../session/session';
import { Badge, Confirm, Empty, ErrorBanner, Field, FormModal, Loading, Modal, PageHead, useApi, useToast } from '../ui';

interface Member { id: string; name: string; email: string; phone: string; roleId: string; roleName: string; status: string; lastLoginAt: string | null }
interface Role { id: string; name: string; description: string; system: boolean; permissions: string[]; members: number; assignable: boolean }
interface RolesData {
  roles: Role[];
  actions: string[];
  modules: { key: string; label: string; group: string }[];
  extra: { key: string; label: string }[];
}

export function TeamPage() {
  const { can } = useSession();
  const allowed = can('team:view');
  const [tab, setTab] = useState<'people' | 'roles'>('people');
  const users = useApi<{ users: Member[] }>(allowed ? '/workspace/team/users' : null);
  const roles = useApi<RolesData>(allowed ? '/workspace/team/roles' : null);

  if (!allowed) return <Empty title="You do not have access to this page" />;
  const error = users.error ?? roles.error;
  const reload = () => { users.reload(); roles.reload(); };

  return (
    <>
      <PageHead title="Team and roles" description="Add your managers and staff, and decide what each role can see and do." />
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'people'} onClick={() => setTab('people')}>People</button>
        <button role="tab" aria-selected={tab === 'roles'} onClick={() => setTab('roles')}>Roles</button>
      </div>
      {error && <ErrorBanner message={error.message} onRetry={reload} />}
      {!users.data || !roles.data ? !error && <Loading /> : tab === 'people' ? (
        <People members={users.data.users} roles={roles.data.roles} reload={reload} />
      ) : (
        <Roles data={roles.data} reload={reload} />
      )}
    </>
  );
}

function People({ members, roles, reload }: { members: Member[]; roles: Role[]; reload: () => void }) {
  const { can, user } = useSession();
  const toast = useToast();
  const manage = can('team:manage');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  const assignable = roles.filter((r) => r.assignable).map((r) => ({ value: r.id, label: r.name }));
  const canTouch = (m: Member) => manage && roles.find((r) => r.id === m.roleId)?.assignable;

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{members.length} people</h2>
        {manage && <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={16} /> Add person</button>}
      </div>
      <div className="table-wrap">
        <table className="data cards">
          <thead><tr>{['Name', 'Email', 'Role', 'Status', 'Last sign-in'].map((h) => <th key={h}><span>{h}</span></th>)}<th className="actions"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id}>
                <td data-label="Name">{m.name}{m.id === user.id && <span className="muted"> (you)</span>}</td>
                <td data-label="Email">{m.email}</td>
                <td data-label="Role">{m.roleName}</td>
                <td data-label="Status"><Badge value={m.status} /></td>
                <td data-label="Last sign-in">{formatDateTime(m.lastLoginAt)}</td>
                <td className="actions right">
                  {canTouch(m) && <button className="btn btn-quiet btn-icon" aria-label={`Edit ${m.name}`} onClick={() => setEditing(m)}><Pencil size={16} /></button>}
                  {canTouch(m) && m.id !== user.id && <button className="btn btn-quiet btn-icon" aria-label={`Remove ${m.name}`} onClick={() => setRemoving(m)}><Trash2 size={16} /></button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {adding && (
        <FormModal title="Add person" submitLabel="Add person" onClose={() => setAdding(false)}
          fields={[
            { key: 'name', label: 'Full name', required: true },
            { key: 'email', label: 'Work email', type: 'email', required: true },
            { key: 'phone', label: 'Phone', type: 'tel' },
            { key: 'roleId', label: 'Role', type: 'select', options: assignable, required: true },
            { key: 'password', label: 'Temporary password', type: 'password', required: true, help: 'At least 8 characters with a letter and a number. Share it privately.' },
          ]}
          onSubmit={async (values) => {
            await api('/workspace/team/users', { method: 'POST', body: values });
            toast(`${values.name} can now sign in`);
            reload();
          }} />
      )}
      {editing && (
        <FormModal title={`Edit ${editing.name}`} submitLabel="Save changes" onClose={() => setEditing(null)}
          initial={{ name: editing.name, phone: editing.phone, roleId: editing.roleId, status: editing.status }}
          fields={[
            { key: 'name', label: 'Full name', required: true },
            { key: 'phone', label: 'Phone', type: 'tel' },
            ...(editing.id === user.id ? [] : [
              { key: 'roleId', label: 'Role', type: 'select' as const, options: assignable },
              { key: 'status', label: 'Status', type: 'select' as const, options: [{ value: 'active', label: 'Active' }, { value: 'disabled', label: 'Disabled' }] },
              { key: 'password', label: 'Reset password', type: 'password' as const, help: 'Leave blank to keep the current one.' },
            ]),
          ]}
          onSubmit={async ({ password, ...values }) => {
            await api(`/workspace/team/users/${editing.id}`, { method: 'PATCH', body: password ? { ...values, password } : values });
            toast('Changes saved');
            reload();
          }} />
      )}
      {removing && (
        <Confirm title="Remove person?" message={`${removing.name} will lose access immediately. Records they created are kept.`} action="Remove"
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await api(`/workspace/team/users/${removing.id}`, { method: 'DELETE' });
            toast(`${removing.name} removed`);
            reload();
          }} />
      )}
    </section>
  );
}

function Roles({ data, reload }: { data: RolesData; reload: () => void }) {
  const { can } = useSession();
  const toast = useToast();
  const manage = can('team:manage');
  const [editing, setEditing] = useState<{ role?: Role; copy?: Role } | null>(null);
  const [removing, setRemoving] = useState<Role | null>(null);

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{data.roles.length} roles</h2>
        {manage && <button className="btn btn-primary" onClick={() => setEditing({})}><Plus size={16} /> New role</button>}
      </div>
      <ul className="alert-list">
        {data.roles.map((role) => (
          <li key={role.id} className="panel-body row-between">
            <div className="grow">
              <h3>{role.name} {!role.system && <span className="badge badge-info">Custom</span>}</h3>
              <p className="muted small">{role.description || 'No description'}</p>
              <p className="small">{role.members} {role.members === 1 ? 'person' : 'people'}</p>
            </div>
            <div className="row">
              <button className="btn" onClick={() => setEditing({ role })}>{role.system || !manage ? 'View access' : 'Edit'}</button>
              {manage && !role.system && <button className="btn btn-danger" onClick={() => setRemoving(role)}>Delete</button>}
            </div>
          </li>
        ))}
      </ul>
      {editing && <RoleEditor data={data} role={editing.role} readOnly={!manage || !!editing.role?.system} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
      {removing && (
        <Confirm title="Delete role?" message={`The ${removing.name} role will be removed.`} action="Delete role" onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await api(`/workspace/team/roles/${encodeURIComponent(removing.id)}`, { method: 'DELETE' });
            toast('Role deleted');
            reload();
          }} />
      )}
    </section>
  );
}

function RoleEditor({ data, role, readOnly, onClose, onSaved }: {
  data: RolesData; role?: Role; readOnly: boolean; onClose: () => void; onSaved: () => void;
}) {
  const { can } = useSession();
  const toast = useToast();
  const all = [...data.modules.flatMap((m) => data.actions.map((a) => `${m.key}:${a}`)), ...data.extra.map((e) => e.key)];
  const holds = (permissions: string[], p: string) => {
    const [module, action] = p.split(':');
    const reserved = ['finance', 'team', 'audit', 'settings'].includes(module);
    return permissions.some((x) => x === '*:*' || x === p || (!reserved && x === `*:${action}`));
  };
  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [selected, setSelected] = useState(() => new Set(role ? all.filter((p) => holds(role.permissions, p)) : []));
  const [error, setError] = useState('');

  const toggle = (permission: string) => {
    const next = new Set(selected);
    const [module, action] = permission.split(':');
    if (next.has(permission)) {
      next.delete(permission);
      // Without view access the other actions are useless.
      if (action === 'view' && data.modules.some((m) => m.key === module)) data.actions.forEach((a) => next.delete(`${module}:${a}`));
    } else {
      next.add(permission);
      if (data.modules.some((m) => m.key === module)) next.add(`${module}:view`);
    }
    setSelected(next);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api(role ? `/workspace/team/roles/${encodeURIComponent(role.id)}` : '/workspace/team/roles', {
        method: role ? 'PATCH' : 'POST', body: { name, description, permissions: [...selected] },
      });
      toast('Role saved');
      onSaved();
    } catch (err) {
      setError((err as ApiError).message);
    }
  };

  return (
    <Modal title={role ? role.name : 'New role'} onClose={onClose}>
      <form onSubmit={save}>
        <div className="modal-body stack">
          {error && <ErrorBanner message={error} />}
          {!readOnly && (
            <div className="form-grid">
              <Field label="Role name" required>{(p) => <input {...p} className="input" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
              <Field label="Description">{(p) => <input {...p} className="input" value={description} onChange={(e) => setDescription(e.target.value)} />}</Field>
            </div>
          )}
          <div className="table-wrap">
            <table className="matrix">
              <thead><tr><th>Module</th>{data.actions.map((a) => <th key={a}>{a[0].toUpperCase() + a.slice(1)}</th>)}</tr></thead>
              <tbody>
                {data.modules.map((m) => (
                  <tr key={m.key}>
                    <td>{m.label}</td>
                    {data.actions.map((a) => {
                      const p = `${m.key}:${a}`;
                      return (
                        <td key={a}>
                          <input type="checkbox" aria-label={`${a} ${m.label}`} checked={selected.has(p)} disabled={readOnly || !can(p)} onChange={() => toggle(p)} />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <fieldset className="stack-s" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="label" style={{ marginBottom: 8 }}>Company access</legend>
            {data.extra.map((e) => (
              <label className="check" key={e.key}>
                <input type="checkbox" checked={selected.has(e.key)} disabled={readOnly || !can(e.key)} onChange={() => toggle(e.key)} />
                {e.label}
              </label>
            ))}
          </fieldset>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>{readOnly ? 'Close' : 'Cancel'}</button>
          {!readOnly && <button className="btn btn-primary">Save role</button>}
        </div>
      </form>
    </Modal>
  );
}
