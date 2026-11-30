'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon, useLoad } from './ui';
import { api } from '@/lib/client';
import { PERIODS, periodRange } from '@/lib/receipts';
import type { Period } from './PeriodPicker';
import type { Claim, Fund } from '@/lib/types';

/* The Home summary and its detail pages all read the same /api/dashboard figures (no separate calculations). */
export interface Dash {
  from: string; to: string; scope: 'company' | 'mine'; total: number; pending: number;
  byMonth: { month: string; spent: number; pending: number }[];
  advances: { outstanding: { count: number; total: number }; pending: { count: number; total: number }; issued: { count: number; total: number }; settled: { count: number; total: number }; overdue: number };
  byCategory: { name: string; total: number; budget: number | null }[];
  byGroup: { name: string; total: number; pct: number; count?: number; categories: { name: string; total: number }[] }[];
  years: { year: number; total: number; claims: number }[];
  status: Record<string, { count: number; total: number }>;
  toApprove: { count: number; total: number }; toApproveAll: { count: number; total: number }; funds: Fund[]; recent: Claim[];
}
export const useDash = (p: Period) => useLoad(() => api<Dash>(`dashboard?from=${p.from}&to=${p.to}`), [p.from, p.to]);

/** "This year", "Last month"… or the dates of a custom period. */
export const periodLabel = (p: Period, fmt: (d: string) => string) =>
  p.key === 'custom' || p.key === 'all' ? `${fmt(p.from)} – ${fmt(p.to)}` : (PERIODS.find(([k]) => k === p.key)?.[1] ?? '');

/** Compact period choice for Home (the full picker with custom dates is on the detail pages). */
export function PeriodSelect({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  return (
    <label className="row small" style={{ gap: 8 }}>
      <span className="muted">Period</span>
      <select className="input" style={{ width: 'auto', minHeight: 44 }} value={value.key} aria-label="Reporting period"
        onChange={(e) => { const k = e.target.value as Exclude<Period['key'], 'custom' | 'all'>; onChange({ key: k, ...periodRange(k) }); }}>
        {PERIODS.filter(([k]) => k !== 'custom').map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        {(value.key === 'custom' || value.key === 'all') && <option value={value.key}>Custom dates</option>}
      </select>
    </label>
  );
}

/** A whole-card link: icon, title, main figure, supporting line, chevron. */
export function SummaryCard({ href, icon, title, value, sub, badge }: { href: string; icon: string; title: string; value: ReactNode; sub?: ReactNode; badge?: number }) {
  return (
    <Link href={href} className="summary-card">
      <span className="sc-icon" aria-hidden><Icon name={icon} size={22} /></span>
      <span className="sc-body">
        <span className="sc-title" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>{title}{badge ? <span className="nav-badge" style={{ marginLeft: 0 }}>{badge}</span> : null}</span>
        <span className="sc-value" style={{ display: 'block' }}>{value}</span>
        {sub && <span className="sc-sub" style={{ display: 'block' }}>{sub}</span>}
      </span>
      <span className="sc-chev" aria-hidden><Icon name="chevronRight" size={20} /></span>
    </Link>
  );
}

/** A status box on a detail page; a link when there is a list to open. */
export function StatusCard({ label, count, noun, total, money, href, note }: { label: string; count: number; noun: string; total: number; money: (n: number) => string; href?: string; note?: ReactNode }) {
  const body = <>
    <span className="st-label"><span>{label}</span>{href && <Icon name="chevronRight" size={16} />}</span>
    <span className="st-amount" style={{ display: 'block' }}>{money(total)}</span>
    <span className="st-count" style={{ display: 'block' }}>{count} {noun}{count === 1 ? '' : 's'}</span>
    {note && <span className="tiny muted" style={{ display: 'block', marginTop: 4 }}>{note}</span>}
  </>;
  return href ? <Link href={href} className="status-card">{body}</Link> : <div className="status-card">{body}</div>;
}
