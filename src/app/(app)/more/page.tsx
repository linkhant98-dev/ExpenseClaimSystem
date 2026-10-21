'use client';
import Link from 'next/link';
import { Icon, useApp } from '@/components/ui';

export default function More() {
  const { user } = useApp();
  const mgr = user.role === 'admin' || user.role === 'finance';
  const items = [
    ...(mgr ? [{ href: '/claims/all', label: 'All claims', icon: 'file', sub: "Everyone's claims" }] : []),
    { href: '/petty-cash', label: 'Petty cash', icon: 'wallet', sub: 'Funds, top-ups and ledger' },
    { href: '/reports', label: 'Reports', icon: 'chart', sub: 'Totals per month and year, Excel and receipts' },
    ...(user.role !== 'employee' ? [{ href: '/approvals', label: 'Approvals', icon: 'inbox', sub: 'Claims waiting for you' }] : []),
    ...(mgr ? [{ href: '/settings', label: 'Settings', icon: 'gear', sub: 'People, categories, alerts' }] : []),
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
    </div>
  );
}
