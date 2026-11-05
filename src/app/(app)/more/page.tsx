'use client';
import Link from 'next/link';
import { Icon, useApp } from '@/components/ui';
import { canApproveAny, canProjects, canSettings, useNavFlags } from '@/components/Shell';
import { VersionTag } from '@/components/VersionTag';

export default function More() {
  const { user, can } = useApp();
  const flags = useNavFlags();
  const items = [
    ...(can('claim.view_all') ? [{ href: '/claims/all', label: 'All claims', icon: 'file', sub: "Everyone's claims" }] : []),
    ...(can('advance.request') || can('claim.view_all') || can('claim.pay') ? [{ href: '/advances', label: 'Cash advances', icon: 'wallet', sub: 'Request money up front, settle with a claim' }] : []),
    { href: '/petty-cash', label: 'Petty cash', icon: 'wallet', sub: 'Funds, top-ups and ledger' },
    ...(canProjects(user, flags) ? [{ href: '/projects', label: 'Projects', icon: 'folder', sub: 'Budgets, spending and advances per project' }] : []),
    { href: '/reports', label: 'Reports', icon: 'chart', sub: 'Totals per month and year, Excel and receipts' },
    { href: '/insights', label: 'Insights', icon: 'trend', sub: 'Trends, approval speed, budgets forecast, things to check' },
    ...(canApproveAny(user) ? [{ href: '/approvals', label: 'Approvals', icon: 'inbox', sub: 'Claims waiting for you' }] : []),
    ...(user.role === 'admin' ? [{ href: '/demo', label: 'Demo data', icon: 'file', sub: 'Load, reset or remove sample data' }] : []),
    ...(canSettings(user) ? [{ href: '/settings', label: 'Settings', icon: 'gear', sub: 'People, roles, categories, alerts' }] : []),
    { href: '/profile', label: 'Profile', icon: 'user', sub: 'Telegram, email, password' },
  ];
  return (
    <div className="page stack">
      <h1>More</h1>
      <div className="card">
        {items.map((i) => (
          <Link key={i.href} href={i.href} className="list-item">
            <div className="avatar"><Icon name={i.icon} size={18} /></div>
            <div className="grow"><div style={{ fontWeight: 600 }}>{i.label}</div><div className="tiny muted">{i.sub}</div></div>
          </Link>
        ))}
      </div>
      <div style={{ textAlign: 'center' }}><VersionTag /></div>
    </div>
  );
}
