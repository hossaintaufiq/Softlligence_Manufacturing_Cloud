'use client';

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { api, ApiError, setUnauthorizedHandler } from '../lib/api';
import { appUrl, PRODUCT_NAMES, type Product } from '../lib/config';
import { SessionProvider, type SessionData } from '../session/session';
import { can as canDo } from '../session/can';
import { ErrorBanner, Loading, ToastProvider, Empty } from '../ui';
import { Shell, type NavGroup, type NavItem } from './Shell';
import type { Meta, ModuleMeta } from '../lib/types';

const MetaContext = createContext<Meta | null>(null);
export function useMeta() {
  const meta = useContext(MetaContext);
  if (!meta) throw new Error('useMeta must be used inside a workspace');
  return meta;
}
export const useModule = (key: string): ModuleMeta | undefined => useMeta().modules.find((m) => m.key === key);

const goToSignIn = (reason?: string) => {
  const params = new URLSearchParams({ next: window.location.href });
  if (reason) params.set('reason', reason);
  window.location.assign(`${appUrl('sso')}/?${params}`);
};

const EXTRA: Record<Product, NavItem & { needs: string }> = {
  steel: { href: '/stock', label: 'Stock position', icon: 'gauge', needs: 'rolling:view' },
  garments: { href: '/tracker', label: 'Order tracker', icon: 'gauge', needs: 'orders:view' },
  retail: { href: '/pos', label: 'Point of sale', icon: 'store', needs: 'sales:create' },
};

/** Signed-in frame shared by the Steel, Garments and Retail apps. */
export function WorkspaceRoot({ product, children }: { product: Product; children: React.ReactNode }) {
  const [session, setSession] = useState<SessionData | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState('');
  const leaving = useRef(false);
  const pathname = usePathname();

  useEffect(() => {
    const expire = () => {
      if (leaving.current) return;
      leaving.current = true;
      goToSignIn('expired');
    };
    setUnauthorizedHandler(expire);
    (async () => {
      try {
        const data = await api<SessionData>('/auth/session?portal=workspace');
        // One sign-in covers all products: send people to the one their company uses.
        if (data.tenant!.vertical !== product) {
          window.location.replace(appUrl(data.tenant!.vertical));
          return;
        }
        setSession(data);
        setMeta(await api<Meta>('/workspace/meta'));
      } catch (e) {
        if ((e as ApiError).status === 401) goToSignIn();
        else setError((e as Error).message);
      }
    })();
    return () => setUnauthorizedHandler(null);
  }, [product]);

  if (error) return <main className="main"><ErrorBanner message={error} onRetry={() => window.location.reload()} /></main>;
  if (!session || !meta) return <Loading />;

  const can = (p: string) => canDo(session.permissions, p);
  const extra = EXTRA[product];
  const viewable = new Set(meta.modules.map((m) => m.key));
  const showExtra = can(extra.needs);

  const groups: NavGroup[] = [
    { items: [{ href: '/', label: 'Overview', icon: 'home' }, ...(showExtra ? [extra] : [])] },
    ...meta.groups
      .map((label) => ({
        label,
        items: meta.modules.filter((m) => m.group === label).map((m) => ({ href: `/m/${m.key}`, label: m.label, icon: m.icon })),
      }))
      .filter((g) => g.items.length),
    {
      label: 'Company',
      items: [
        ...(can('finance:view') ? [{ href: '/finance', label: 'Financial reports', icon: 'finance' }] : []),
        ...(meta.modules.some((m) => can(`${m.key}:export`)) ? [{ href: '/reports', label: 'Report builder', icon: 'file' }] : []),
        ...(can('team:view') ? [{ href: '/team', label: 'Team and roles', icon: 'team' }] : []),
        ...(can('audit:view') ? [{ href: '/activity', label: 'Activity log', icon: 'history' }] : []),
        ...(can('settings:manage') ? [{ href: '/settings', label: 'Company settings', icon: 'settings' }] : []),
        { href: '/account', label: 'My account', icon: 'key' },
      ],
    },
  ];

  // The three destinations a phone user needs most, from what their role allows.
  const priority: Record<Product, string[]> = {
    steel: ['heats', 'scrap_receipts', 'sales_orders', 'quality', 'invoices', 'employees'],
    garments: ['orders', 'sewing', 'cutting', 'inspections', 'invoices', 'employees'],
    retail: ['sales', 'products', 'deliveries', 'purchases', 'invoices', 'employees'],
  };
  const shortcuts = priority[product]
    .map((key) => meta.modules.find((m) => m.key === key))
    .filter((m): m is ModuleMeta => !!m)
    .slice(0, product === 'retail' && showExtra ? 1 : 2)
    .map((m) => ({ href: `/m/${m.key}`, label: m.label.split(' ').pop()!.replace(/^./, (c) => c.toUpperCase()), icon: m.icon }));
  const bottom: NavItem[] = [
    { href: '/', label: 'Home', icon: 'home' },
    ...(product === 'retail' && showExtra ? [{ href: '/pos', label: 'Sell', icon: 'store' }] : []),
    ...shortcuts,
  ];

  const signOut = async () => {
    leaving.current = true;
    await api('/auth/logout', { method: 'POST', body: { portal: 'workspace' } }).catch(() => {});
    window.location.assign(`${appUrl('sso')}/?reason=signed-out`);
  };

  const moduleKey = pathname.startsWith('/m/') ? pathname.split('/')[2] : null;
  const blocked = moduleKey && !viewable.has(moduleKey);

  return (
    <SessionProvider data={session} portal="workspace" signOut={signOut} onExpired={() => !leaving.current && ((leaving.current = true), goToSignIn('expired'))}>
      <MetaContext.Provider value={meta}>
        <ToastProvider>
          <Shell brand={`Softlligence ${PRODUCT_NAMES[product]}`} subtitle={session.tenant!.name} groups={groups} bottom={bottom} search>
            {blocked ? <Empty title="You do not have access to this page">Ask your company owner if your role should include it.</Empty> : children}
          </Shell>
        </ToastProvider>
      </MetaContext.Provider>
    </SessionProvider>
  );
}
