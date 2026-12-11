'use client';

import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Factory } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { appUrl, type AppName } from '../lib/config';
import { appPath } from '../lib/nav';
import type { SessionData } from '../session/session';
import { ErrorBanner, Field, Loading } from '../ui';

const LINES = [
  { name: 'Steel', color: '#5aaee0', steps: ['Scrap', 'Melt', 'Cast', 'Roll', 'Dispatch', 'Cash'] },
  { name: 'Garments', color: '#8b8bf0', steps: ['Order', 'Fabric', 'Cut', 'Sew', 'Ship', 'Cash'] },
  { name: 'Retail', color: '#3fbf95', steps: ['Buy', 'Stock', 'Sell', 'Deliver', 'Return', 'Cash'] },
];

const DEMO = [
  { label: 'Steel owner', email: 'manager@steel.com', password: 'steel123' },
  { label: 'Steel operator (limited role)', email: 'operator@steel.com', password: 'demo1234' },
  { label: 'Garments owner', email: 'manager@acme.com', password: 'manager123' },
  { label: 'Retail owner', email: 'manager@local.com', password: 'local123' },
  { label: 'Retail cashier (limited role)', email: 'cashier@local.com', password: 'demo1234' },
];

// This build is a product showcase, so the demo logins are listed, also in production.
// Set NEXT_PUBLIC_SHOW_DEMO=false for an installation that goes to a customer.
const showDemo = process.env.NEXT_PUBLIC_SHOW_DEMO !== 'false';

/** Only return people to one of our own apps, never to an arbitrary address. */
function safeReturn(next: string | null, product: AppName): string {
  const home = appUrl(product);
  if (!next) return home;
  try {
    const url = new URL(next);
    return url.origin === new URL(home).origin ? url.href : home;
  } catch {
    return home;
  }
}

function AuthLayout({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth-aside">
        <div className="row" style={{ gap: 10 }}>
          <span className="brand-mark" aria-hidden="true"><Factory size={19} /></span>
          <b>Softlligence Manufacturing Cloud</b>
        </div>
        <h1>{heading}</h1>
        <div className="auth-lines" aria-hidden="true">
          {LINES.map((line) => (
            <div className="auth-line" key={line.name} style={{ ['--line-color' as string]: line.color }}>
              <b>{line.name}</b>
              <ol>{line.steps.map((s) => <li key={s}>{s}</li>)}</ol>
            </div>
          ))}
        </div>
      </aside>
      <main className="auth-main">
        <div className="auth-card">{children}</div>
      </main>
    </div>
  );
}

function SignInForm({ title, intro, portal, demo, notice, onSignedIn }: {
  title: string; intro: string; portal: 'workspace' | 'platform'; notice?: string;
  demo?: { label: string; email: string; password: string }[]; onSignedIn: (session: SessionData) => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSignedIn(await api<SessionData>('/auth/login', { method: 'POST', body: { email, password, portal } }));
    } catch (err) {
      setError((err as ApiError).message);
      setBusy(false);
    }
  };

  return (
    <>
      <div className="stack-s" style={{ marginBottom: 20 }}>
        <h2 style={{ fontSize: 22 }}>{title}</h2>
        <p className="muted">{intro}</p>
      </div>
      <form className="stack" onSubmit={submit} noValidate>
        {notice && !error && <div className="banner banner-warn" role="status">{notice}</div>}
        {error && <ErrorBanner message={error} />}
        <Field label="Email">
          {(p) => <input {...p} className="input" type="email" name="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
        <Field label="Password">
          {(p) => (
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input {...p} className="input" type={visible ? 'text' : 'password'} name="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" className="btn btn-icon" onClick={() => setVisible(!visible)} aria-label={visible ? 'Hide password' : 'Show password'}>
                {visible ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          )}
        </Field>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="muted small">Forgot your password? Ask your company administrator to reset it. Sessions last 30 minutes.</p>
      </form>
      {showDemo && demo && (
        <div className="demo">
          <p className="muted small" style={{ marginBottom: 4 }}>Demo accounts. Select one to fill in the form.</p>
          {demo.map((d) => (
            <button key={d.email} type="button" onClick={() => { setEmail(d.email); setPassword(d.password); setError(''); }}>
              <span>{d.label}</span>
              <span className="demo-login muted">
                <span>{d.email}</span>
                <span>Password: <code>{d.password}</code></span>
              </span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** Single sign-on for the three products. */
export function SignInPage() {
  const [state, setState] = useState<{ checking: boolean; next: string | null; reason: string | null }>({ checking: true, next: null, reason: null });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const next = params.get('next');
    const reason = params.get('reason');
    api<SessionData>('/auth/session?portal=workspace')
      .then((s) => window.location.replace(safeReturn(next, s.tenant!.vertical)))
      .catch(() => setState({ checking: false, next, reason }));
  }, []);

  if (state.checking) return <Loading />;
  const notice =
    state.reason === 'expired' ? 'Your 30 minute session ended. Sign in to carry on.'
    : state.reason === 'signed-out' ? 'You are signed out.' : undefined;

  return (
    <AuthLayout heading="Your whole business, from first delivery to final payment.">
      <SignInForm
        title="Sign in"
        intro="One account for Steel, Garments and Retail. We take you to your company's workspace."
        portal="workspace"
        notice={notice}
        demo={DEMO}
        onSignedIn={(s) => window.location.assign(safeReturn(state.next, s.tenant!.vertical))}
      />
    </AuthLayout>
  );
}

export function AdminSignInPage() {
  return (
    <AuthLayout heading="Platform control for every company on the cloud.">
      <SignInForm
        title="Super admin sign in"
        intro="For Softlligence staff only. Company users sign in on the main sign-in page."
        portal="platform"
        onSignedIn={() => window.location.assign(appPath('/'))}
      />
    </AuthLayout>
  );
}
