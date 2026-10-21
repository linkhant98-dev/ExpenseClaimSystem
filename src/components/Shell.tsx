'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { AppProvider, Icon, initials, useApp } from './ui';
import { api, ROLE_LABEL } from '@/lib/client';
import type { PublicUser, Settings } from '@/lib/types';

export interface NavFlags { custodian: boolean }

export function navItems(user: PublicUser, flags: NavFlags) {
  const mgr = user.role === 'admin' || user.role === 'finance';
  return [
    { href: '/', label: 'Dashboard', icon: 'home' },
    { href: '/claims', label: 'My claims', icon: 'receipt' },
    ...(user.role !== 'employee' ? [{ href: '/approvals', label: 'Approvals', icon: 'inbox', badge: true }] : []),
    ...(mgr ? [{ href: '/claims/all', label: 'All claims', icon: 'file' }] : []),
    ...(mgr || flags.custodian ? [{ href: '/petty-cash', label: 'Petty cash', icon: 'wallet' }] : []),
    { href: '/reports', label: 'Reports', icon: 'chart' },
    ...(mgr ? [{ href: '/settings', label: 'Settings', icon: 'gear' }] : []),
    { href: '/profile', label: 'Profile', icon: 'user' },
  ];
}

const isActive = (path: string, href: string) =>
  href === '/' ? path === '/' : href === '/claims' ? path === '/claims' || (path.startsWith('/claims/') && !path.startsWith('/claims/all')) : path.startsWith(href);

function Frame({ flags, children }: { flags: NavFlags; children: ReactNode }) {
  const { user, settings } = useApp();
  const path = usePathname();
  const router = useRouter();
  const [pending, setPending] = useState(0);
  const items = navItems(user, flags);

  useEffect(() => {
    if (user.role === 'employee') return;
    api<{ claims: unknown[] }>('claims?scope=approvals').then((r) => setPending(r.claims.length)).catch(() => {});
  }, [path, user.role]);

  const logout = async () => { await api('auth/logout', { method: 'POST' }); router.replace('/login'); router.refresh(); };
  const tabs = [
    { href: '/', label: 'Home', icon: 'home' },
    { href: '/claims', label: 'Claims', icon: 'receipt' },
    { href: '/claims/new', label: 'New', icon: 'plus', big: true },
    user.role === 'employee' ? { href: '/reports', label: 'Reports', icon: 'chart' } : { href: '/approvals', label: 'Approve', icon: 'inbox', badge: true },
    { href: '/more', label: 'More', icon: 'menu' },
  ];

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><img src="/icon.svg" className="brand-mark" alt="" /><div>Expense Claims<small>{settings.companyName}</small></div></div>
        <Link href="/claims/new" className="btn primary block" style={{ marginBottom: 14 }}><Icon name="plus" /> New claim</Link>
        <nav className="stack-sm" style={{ gap: 2 }}>
          {items.map((i) => (
            <Link key={i.href} href={i.href} className={`nav-link${isActive(path, i.href) ? ' active' : ''}`}>
              <Icon name={i.icon} />{i.label}{i.badge && pending > 0 && <span className="nav-badge">{pending}</span>}
            </Link>
          ))}
        </nav>
        <div className="spacer" />
        <div className="me row">
          <div className="avatar">{initials(user.name)}</div>
          <div className="grow"><div className="ellipsis" style={{ fontWeight: 600 }}>{user.name}</div><div className="muted tiny">{ROLE_LABEL[user.role]}</div></div>
          <button className="btn ghost icon sm" onClick={logout} title="Sign out" aria-label="Sign out"><Icon name="logout" /></button>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <div className="brand grow"><img src="/icon.svg" className="brand-mark" alt="" /><div className="ellipsis">{settings.companyName}</div></div>
          <Link href="/profile" className="avatar" aria-label="Profile">{initials(user.name)}</Link>
        </header>
        {user.defaultPw && (
          <div className="page" style={{ paddingBottom: 0 }}>
            <div className="alert warn">You are using a starting password. <Link href="/profile">Change it now</Link> to keep your account safe.</div>
          </div>
        )}
        {children}
      </div>
      <nav className="tabbar">
        {tabs.map((t) => t.big ? (
          <Link key={t.href} href={t.href} className="tab-new" aria-label="New claim"><span><Icon name="plus" /></span></Link>
        ) : (
          <Link key={t.href} href={t.href} className={`tab${isActive(path, t.href) || (t.href === '/more' && ['/petty-cash', '/settings', '/profile', '/claims/all', ...(user.role === 'employee' ? [] : ['/reports'])].some((p) => path.startsWith(p))) ? ' active' : ''}`}>
            <Icon name={t.icon} />{t.label}{t.badge && pending > 0 && <span className="nav-badge">{pending}</span>}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function Shell({ user, settings, flags, children }: { user: PublicUser; settings: Settings; flags: NavFlags; children: ReactNode }) {
  return <AppProvider user={user} settings={settings}><Frame flags={flags}>{children}</Frame></AppProvider>;
}
