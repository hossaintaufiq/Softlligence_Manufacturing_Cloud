'use client';

import React, { useEffect, useRef, useState } from 'react';
import { appPath, usePathname } from '../lib/nav';
import { api, ApiError, setUnauthorizedHandler } from '../lib/api';
import { SessionProvider, type SessionData } from '../session/session';
import { can } from '../session/can';
import { Shell } from '../shell/Shell';
import { ErrorBanner, Loading, ToastProvider } from '../ui';

/** The super admin console has its own sign-in and its own session. */
export function AdminRoot({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLogin = pathname === '/login';
  const [session, setSession] = useState<SessionData | null>(null);
  const [error, setError] = useState('');
  const leaving = useRef(false);

  const toLogin = () => {
    if (leaving.current) return;
    leaving.current = true;
    window.location.assign(appPath('/login'));
  };

  useEffect(() => {
    if (isLogin) return;
    setUnauthorizedHandler(toLogin);
    api<SessionData>('/auth/session?portal=platform')
      .then(setSession)
      .catch((e: ApiError) => (e.status === 401 ? toLogin() : setError(e.message)));
    return () => setUnauthorizedHandler(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLogin]);

  if (isLogin) return <ToastProvider>{children}</ToastProvider>;
  if (error) return <main className="main"><ErrorBanner message={error} onRetry={() => window.location.reload()} /></main>;
  if (!session) return <Loading />;

  const allowed = (p: string) => can(session.permissions, p);
  const items = [
    { href: '/', label: 'Overview', icon: 'home', needs: 'tenants:view' },
    { href: '/companies', label: 'Companies', icon: 'building', needs: 'tenants:view' },
    { href: '/users', label: 'Users', icon: 'users', needs: 'users:view' },
    { href: '/sessions', label: 'Live sessions', icon: 'monitor', needs: 'users:view' },
    { href: '/staff', label: 'Platform staff', icon: 'team', needs: 'staff:manage' },
    { href: '/audit', label: 'Audit log', icon: 'history', needs: 'audit:view' },
  ].filter((i) => allowed(i.needs));

  const signOut = async () => {
    leaving.current = true;
    await api('/auth/logout', { method: 'POST', body: { portal: 'platform' } }).catch(() => {});
    window.location.assign(appPath('/login'));
  };

  return (
    <SessionProvider data={session} portal="platform" signOut={signOut} onExpired={toLogin}>
      <ToastProvider>
        <Shell brand="Super Admin" subtitle="Softlligence platform"
          groups={[{ items }, { label: 'You', items: [{ href: '/account', label: 'My account', icon: 'key' }] }]}
          bottom={items.slice(0, 3).map((i) => ({ ...i, label: i.label.split(' ')[0] }))}>
          {children}
        </Shell>
      </ToastProvider>
    </SessionProvider>
  );
}
