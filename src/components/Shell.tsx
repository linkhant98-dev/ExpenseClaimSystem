'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, Suspense, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppProvider, Icon, initials, useApp } from './ui';
import { api } from '@/lib/client';
import { logoUrl } from '@/lib/theme';
import { forgetPushToken } from '@/lib/native';
import { NativeBridge } from './NativeBridge';
import { ThemeToggle } from './ThemeToggle';
import { VersionChip } from './VersionTag';
import { NavTracker } from './BackButton';
import type { PublicUser, Settings } from '@/lib/types';
import type { Perm } from '@/lib/perms';

export interface NavFlags { custodian: boolean; projectManager: boolean }
const FlagsCtx = createContext<NavFlags>({ custodian: false, projectManager: false });
/** What the menu knows about you beyond permissions (keeps a fund, manages a project). */
export const useNavFlags = () => useContext(FlagsCtx);

/** Hide or show the desktop side menu; remembered on this device. */
function setNavHidden(hidden: boolean) {
  if (hidden) document.documentElement.dataset.nav = 'hidden'; else delete document.documentElement.dataset.nav;
  try { if (hidden) localStorage.setItem('ec.nav', 'hidden'); else localStorage.removeItem('ec.nav'); } catch { /* private mode: just this visit */ }
}

const has = (u: PublicUser, ...p: Perm[]) => p.some((x) => u.permissions.includes(x));
export const canApproveAny = (u: PublicUser) => has(u, 'claim.approve', 'claim.approve_final', 'claim.approve_any');
export const canSettings = (u: PublicUser) => has(u, 'settings.manage', 'user.manage', 'role.manage', 'category.manage');
export const canProjects = (u: PublicUser, flags: NavFlags) => flags.projectManager || has(u, 'project.manage', 'report.view_all');
export const canPetty = (u: PublicUser, flags: NavFlags) => flags.custodian || has(u, 'petty.view', 'petty.manage', 'claim.pay');

export function navItems(user: PublicUser, flags: NavFlags) {
  return [
    { href: '/', label: 'Dashboard', icon: 'home' },
    ...(has(user, 'claim.create') ? [{ href: '/claims', label: 'My claims', icon: 'receipt' }] : []),
    ...(has(user, 'advance.request', 'claim.view_all', 'claim.pay') ? [{ href: '/advances', label: 'Cash advances', icon: 'wallet' }] : []),
    ...(canApproveAny(user) ? [{ href: '/approvals', label: 'Approvals', icon: 'inbox', badge: true }] : []),
    ...(has(user, 'claim.view_all', 'claim.approve_any') ? [{ href: '/claims/all', label: 'All claims', icon: 'file' }]
      : has(user, 'claim.pay') ? [{ href: '/claims/all?status=approved', label: 'To pay', icon: 'file' }] : []),
    ...(canPetty(user, flags) ? [{ href: '/petty-cash', label: 'Petty cash', icon: 'wallet' }] : []),
    ...(canProjects(user, flags) ? [{ href: '/projects', label: 'Projects', icon: 'folder' }] : []),
    { href: '/reports', label: 'Reports', icon: 'chart' },
    { href: '/insights', label: 'Insights', icon: 'trend' },
    ...(user.role === 'admin' ? [{ href: '/demo', label: 'Demo data', icon: 'file' }] : []),
    ...(canSettings(user) ? [{ href: '/settings', label: 'Settings', icon: 'gear' }] : []),
    { href: '/profile', label: 'Profile', icon: 'user' },
  ];
}

const isActive = (path: string, link: string, href = link.split('?')[0]) =>
  href === '/' ? path === '/' || path.startsWith('/summary/') : href === '/claims' ? path === '/claims' || (path.startsWith('/claims/') && !path.startsWith('/claims/all')) : path.startsWith(href);

function Frame({ flags, children }: { flags: NavFlags; children: ReactNode }) {
  const { user, settings } = useApp();
  const path = usePathname();
  const router = useRouter();
  const [pending, setPending] = useState(0);
  const items = navItems(user, flags);

  useEffect(() => {
    if (!canApproveAny(user)) return;
    api<{ claims: unknown[] }>('claims?scope=approvals').then((r) => setPending(r.claims.length)).catch(() => {});
  }, [path, user]);

  const logout = async () => { await forgetPushToken(); await api('auth/logout', { method: 'POST' }); router.replace('/login'); router.refresh(); };
  const tabs = [
    { href: '/', label: 'Home', icon: 'home' },
    { href: '/claims', label: 'Claims', icon: 'receipt' },
    ...(user.permissions.includes('claim.create') ? [{ href: '/claims/new', label: 'New', icon: 'plus', big: true }] : []),
    !canApproveAny(user) ? { href: '/reports', label: 'Reports', icon: 'chart' } : { href: '/approvals', label: 'Approve', icon: 'inbox', badge: true },
    { href: '/more', label: 'More', icon: 'menu' },
  ];

  return (
    <div className="shell">
      <button className="nav-show btn icon" onClick={() => setNavHidden(false)} title="Show menu" aria-label="Show menu"><Icon name="menu" /></button>
      <aside className="sidebar">
        <button className="nav-hide btn ghost icon sm" onClick={() => setNavHidden(true)} title="Hide menu" aria-label="Hide menu"><Icon name="chevronLeft" /></button>
        <div className="brand" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 8 }}>
          <div className="row" style={{ gap: 8, alignItems: 'center' }}><img src={logoUrl(settings)} className="logo" alt={settings.companyName} /><VersionChip /></div>
          <div className="eyebrow" style={{ fontSize: 10.5 }}>{settings.appName}</div>
          {settings.companyName && settings.companyName !== 'Sunfix' && <span className="brand-sub" style={{ marginTop: -4 }}>{settings.companyName}</span>}
        </div>
        {user.permissions.includes('claim.create') && <Link href="/claims/new" className="btn primary block" style={{ marginBottom: 14 }}><Icon name="plus" /> New claim</Link>}
        <nav className="stack-sm" style={{ gap: 2 }}>
          {items.map((i) => (
            <Link key={i.href} href={i.href} className={`nav-link${isActive(path, i.href) ? ' active' : ''}`}>
              <Icon name={i.icon} />{i.label}{i.badge && pending > 0 && <span className="nav-badge">{pending}</span>}
            </Link>
          ))}
        </nav>
        <div className="spacer" />
        <div style={{ padding: '0 4px 10px' }}><ThemeToggle /></div>
        <div className="me row">
          <div className="avatar">{initials(user.name)}</div>
          <div className="grow"><div className="ellipsis" style={{ fontWeight: 600 }}>{user.name}</div><div className="muted tiny">{user.roleName}</div></div>
          <button className="btn ghost icon sm" onClick={logout} title="Sign out" aria-label="Sign out"><Icon name="logout" /></button>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <div className="brand grow" style={{ gap: 10 }}><img src={logoUrl(settings)} className="logo logo-sm" alt={settings.companyName} /><VersionChip /></div>
          <ThemeToggle />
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
          <Link key={t.href} href={t.href} className={`tab${isActive(path, t.href) || (t.href === '/more' && ['/petty-cash', '/advances', '/demo', '/settings', '/profile', '/claims/all', ...(canApproveAny(user) ? ['/reports'] : [])].some((p) => path.startsWith(p))) ? ' active' : ''}`}>
            <Icon name={t.icon} />{t.label}{t.badge && pending > 0 && <span className="nav-badge">{pending}</span>}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function Shell({ user, settings, flags, children }: { user: PublicUser; settings: Settings; flags: NavFlags; children: ReactNode }) {
  return <AppProvider user={user} settings={settings}><FlagsCtx.Provider value={flags}><Suspense fallback={null}><NavTracker /></Suspense><Frame flags={flags}>{children}</Frame></FlagsCtx.Provider><NativeBridge /></AppProvider>;
}
