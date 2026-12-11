'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogOut, Menu, Search } from 'lucide-react';
import { SessionTimer, useSession } from '../session/session';
import { api } from '../lib/api';
import { Icon } from './icons';

export interface NavItem { href: string; label: string; icon: string }
export interface NavGroup { label?: string; items: NavItem[] }

export function Shell({ brand, subtitle, groups, bottom, search, children }: {
  brand: string; subtitle: string; groups: NavGroup[]; bottom: NavItem[]; search?: boolean; children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { user, signOut } = useSession();
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const current = (href: string) =>
    (href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`)) ? 'page' : undefined;

  return (
    <div className="shell">
      <aside className={`sidebar${open ? ' open' : ''}`}>
        <div className="brand">
          <div className="brand-mark" aria-hidden="true"><Icon name="logo" size={19} /></div>
          <div>
            <b>{brand}</b>
            <span>{subtitle}</span>
          </div>
        </div>
        <nav className="nav" aria-label="Main">
          {groups.map((group, i) => (
            <div className="nav-group" key={group.label ?? i}>
              {group.label && <p>{group.label}</p>}
              {group.items.map((item) => (
                <Link key={item.href} href={item.href} aria-current={current(item.href)}>
                  <Icon name={item.icon} size={17} />
                  {item.label}
                </Link>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      {open && <button className="scrim" aria-label="Close menu" onClick={() => setOpen(false)} />}

      <div className="with-sidebar">
        <header className="topbar">
          <button className="btn btn-quiet btn-icon menu-button" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu size={20} />
          </button>
          {search && <GlobalSearch />}
          <span className={`topbar-gap${search ? '' : ' alone'}`} />
          <SessionTimer />
          <Link href="/account" className="user-chip">
            <b>{user.name}</b>
            <span>{user.roleName}</span>
          </Link>
          <button className="btn btn-quiet btn-icon" onClick={signOut} aria-label="Sign out" title="Sign out">
            <LogOut size={18} />
          </button>
        </header>
        <main className="main">{children}</main>
      </div>

      <nav className="bottom-nav" aria-label="Quick">
        {bottom.map((item) => (
          <Link key={item.href} href={item.href} aria-current={current(item.href)}>
            <Icon name={item.icon} size={20} />
            {item.label}
          </Link>
        ))}
        <button onClick={() => setOpen(true)}>
          <Menu size={20} />
          Menu
        </button>
      </nav>
    </div>
  );
}

interface Hit { module: string; label: string; id: string; title: string }

function GlobalSearch() {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    setQ('');
    setHits(null);
  }, [pathname]);

  useEffect(() => {
    if (q.trim().length < 2) {
      setHits(null);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      api<{ results: Hit[] }>(`/workspace/search?q=${encodeURIComponent(q.trim())}`)
        .then((r) => live && setHits(r.results))
        .catch(() => live && setHits([]));
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q]);

  return (
    <div className="search" onKeyDown={(e) => e.key === 'Escape' && setQ('')}>
      <Search size={16} aria-hidden="true" />
      <input className="input" type="search" placeholder="Search records" aria-label="Search all records" value={q} onChange={(e) => setQ(e.target.value)} />
      {hits && (
        <div className="search-results">
          {hits.length === 0 && <p className="muted small" style={{ padding: 10 }}>Nothing matches “{q}”.</p>}
          {hits.map((h) => (
            <Link key={h.id} href={`/m/${h.module}/${h.id}`} onClick={() => setQ('')}>
              <span>{h.title}</span>
              <span className="muted small">{h.label}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
