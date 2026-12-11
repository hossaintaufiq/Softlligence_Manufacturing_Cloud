'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, LogOut, Menu, Search, UserRound, X } from 'lucide-react';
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
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => setOpen(false), [pathname]);
  // With no scrollbar to show where you are, keep the current page in view.
  useEffect(() => {
    navRef.current?.querySelector('[aria-current=page]')?.scrollIntoView({ block: 'nearest' });
  }, [pathname, open]);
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
        <div className="sidebar-head">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true"><Icon name="logo" size={19} /></div>
            <div>
              <b>{brand}</b>
              <span>{subtitle}</span>
            </div>
          </div>
          <button className="btn btn-quiet btn-icon menu-close" onClick={() => setOpen(false)} aria-label="Close menu">
            <X size={19} />
          </button>
        </div>
        <nav className="nav" aria-label="Main" ref={navRef}>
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
        <div className="sidebar-foot">
          <button className="signout" onClick={signOut}>
            <LogOut size={17} aria-hidden="true" /> Sign out
          </button>
        </div>
      </aside>
      {open && <button className="scrim" tabIndex={-1} aria-hidden="true" onClick={() => setOpen(false)} />}

      <div className="with-sidebar">
        <header className="topbar">
          <button className="btn btn-quiet btn-icon menu-button" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu size={20} />
          </button>
          {search && <GlobalSearch />}
          <span className={`topbar-gap${search ? '' : ' alone'}`} />
          <SessionTimer />
          <AccountMenu name={user.name} role={user.roleName} email={user.email} signOut={signOut} />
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

function AccountMenu({ name, role, email, signOut }: { name: string; role: string; email: string; signOut: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const initials = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div className="account" ref={ref}>
      <button className="account-button" aria-expanded={open} aria-label={`Account menu for ${name}`} onClick={() => setOpen(!open)}>
        <span className="avatar" aria-hidden="true">{initials}</span>
        <span className="account-name">
          <b>{name}</b>
          <span>{role}</span>
        </span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open && (
        <div className="account-menu">
          <div className="account-who">
            <b>{name}</b>
            <span className="muted small">{email}</span>
          </div>
          <Link href="/account" onClick={() => setOpen(false)}><UserRound size={16} aria-hidden="true" /> My account</Link>
          <button onClick={signOut}><LogOut size={16} aria-hidden="true" /> Sign out</button>
        </div>
      )}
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
