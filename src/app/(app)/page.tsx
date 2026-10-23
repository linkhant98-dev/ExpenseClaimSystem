'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Empty, Icon, Kpi, Loading, MonthBars, StatusBadge, useApp, useLoad } from '@/components/ui';
import { api, fmtDate, fmtShort } from '@/lib/client';
import { DemoBar } from '@/components/DemoBar';
import { PeriodPicker, initialPeriod, monthLabels, monthPeriod, type Period } from '@/components/PeriodPicker';
import type { Claim, Fund } from '@/lib/types';

interface Dash {
  from: string; to: string; scope: 'company' | 'mine'; total: number; pending: number;
  byMonth: { month: string; spent: number; pending: number }[];
  advances: { outstanding: { count: number; total: number }; pending: { count: number; total: number }; issued: { count: number; total: number }; settled: { count: number; total: number }; overdue: number };
  byCategory: { name: string; total: number; budget: number | null }[];
  byGroup: { name: string; total: number; pct: number }[];
  years: { year: number; total: number; claims: number }[];
  status: Record<string, { count: number; total: number }>;
  toApprove: { count: number; total: number }; funds: Fund[]; recent: Claim[];
}

export default function Dashboard() {
  const { user, money, can } = useApp();
  const [period, setPeriod] = useState<Period>(() => initialPeriod('this_year'));
  const { data, error } = useLoad(() => api<Dash>(`dashboard?from=${period.from}&to=${period.to}`), [period.from, period.to]);
  const mgr = can('report.view_all');
  const approver = can('claim.approve') || can('claim.approve_final') || can('claim.approve_any');
  const nowKey = new Date().toISOString().slice(0, 7);
  const thisMonth = data ? data.byMonth.findIndex((m) => m.month === nowKey) : -1;

  return (
    <div className="page stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1>Hello, {user.name.split(' ')[0]}</h1>
          <div className="muted small">{data?.scope === 'company' ? 'Company-wide spending' : 'Your expense claims'}</div>
        </div>
        <div className="row">
          {can('advance.request') && <Link href="/advances/new" className="btn hide-sm"><Icon name="wallet" /> Request advance</Link>}
          {can('claim.create') && <Link href="/claims/new" className="btn primary hide-sm"><Icon name="plus" /> New claim</Link>}
        </div>
      </div>
      <div className="card card-pad"><PeriodPicker value={period} onChange={setPeriod} /></div>
      {error && <div className="alert error">{error}</div>}
      <DemoBar />
      {!data ? <Loading /> : (
        <>
          <div className="grid kpis">
            <Kpi label="Spent in period" value={money(data.total)} sub={data.pending ? `+ ${money(data.pending)} waiting for approval` : 'Approved and paid'} href="/reports" />
            <Kpi label="Waiting for approval" value={money(data.status.submitted?.total ?? 0)} sub={`${data.status.submitted?.count ?? 0} claim(s)`} href={can('claim.view_all') ? '/claims/all?status=submitted' : '/claims?status=submitted'} />
            {approver
              ? <Kpi label="For you to approve" value={data.toApprove.count} sub={money(data.toApprove.total)} href="/approvals" />
              : <Kpi label="Drafts" value={data.status.draft?.count ?? 0} sub="Not submitted yet" href="/claims?status=draft" />}
            {can('claim.pay')
              ? <Kpi label="Approved, to pay" value={money(data.status.approved?.total ?? 0)} sub={`${data.status.approved?.count ?? 0} claim(s)`} href="/claims/all?status=approved" />
              : <Kpi label="Paid to you" value={money(data.status.paid?.total ?? 0)} sub={`${data.status.paid?.count ?? 0} claim(s), all years`} href="/claims?status=paid" />}
          </div>

          {(data.advances.outstanding.count > 0 || data.advances.pending.count > 0 || data.advances.issued.count > 0) && (
            <div className="card">
              <div className="card-head"><h2>Cash advances</h2><Link href="/advances" className="small">Open</Link></div>
              <div className="grid kpis card-pad" style={{ paddingTop: 12 }}>
                <Kpi label="Outstanding (not settled)" value={money(data.advances.outstanding.total)} sub={`${data.advances.outstanding.count} advance(s)${data.advances.overdue ? ` · ${data.advances.overdue} over 30 days` : ''}`} href="/advances?status=paid" />
                <Kpi label="Waiting for approval / payment" value={money(data.advances.pending.total)} sub={`${data.advances.pending.count} advance(s)`} href="/advances?status=submitted" />
                <Kpi label="Disbursed in period" value={money(data.advances.issued.total)} sub={`${data.advances.issued.count} advance(s)`} />
                <Kpi label="Settled in period" value={money(data.advances.settled.total)} sub={`${data.advances.settled.count} advance(s)`} href="/advances?status=settled" />
              </div>
            </div>
          )}

          <div className="grid two">
            <div className="card card-pad">
              <div className="row between wrap">
                <h2>Monthly spending</h2>
                <div className="legend"><span><i style={{ background: 'var(--chart-1)' }} />Approved</span><span><i style={{ background: 'var(--chart-2)' }} />Pending</span></div>
              </div>
              <MonthBars data={data.byMonth.map((m) => ({ a: m.spent, b: m.pending }))} labels={monthLabels(data.byMonth.map((m) => m.month))} fmt={fmtShort} highlight={thisMonth >= 0 ? thisMonth : undefined} onPick={(i) => setPeriod(monthPeriod(data.byMonth[i].month))} />
            </div>
            <div className="card card-pad stack-sm">
              <div className="row between"><h2>Categories of expense</h2><span className="tiny muted">% mark</span></div>
              {data.byGroup.length === 0 ? <div className="muted small">No approved spending in this period.</div> : data.byGroup.slice(0, 8).map((g) => {
                const budget = data.byCategory.find((c) => c.name === g.name)?.budget ?? null;
                const over = budget !== null && g.total > budget;
                return (
                  <div key={g.name}>
                    <div className="row between small"><span className="ellipsis">{g.name}</span><span><span className="num" style={{ fontWeight: 600 }}>{money(g.total)}</span> <span className="muted num" style={{ display: 'inline-block', minWidth: 44, textAlign: 'right' }}>{(g.pct * 100).toFixed(1)}%</span></span></div>
                    <div className={`meter${over ? ' over' : ''}`}><div style={{ width: `${Math.min(100, g.pct * 100)}%` }} /></div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid two">
            <div className="card">
              <div className="card-head"><h2>Recent claims</h2><Link href={can('claim.view_all') ? '/claims/all' : '/claims'} className="small">See all</Link></div>
              {data.recent.length === 0 ? <Empty>No claims yet. <Link href="/claims/new">Create your first claim</Link>.</Empty> : data.recent.map((c) => (
                <Link key={c.id} href={`/claims/${c.id}`} className="list-item">
                  <div className="grow">
                    <div className="ellipsis" style={{ fontWeight: 600 }}>{c.title}</div>
                    <div className="tiny muted ellipsis">{c.claimNo}{mgr ? ` · ${c.userName}` : ''} · {fmtDate(c.submittedAt || c.createdAt)}</div>
                  </div>
                  <div className="right"><div className="num" style={{ fontWeight: 650 }}>{money(c.total)}</div><StatusBadge status={c.status} /></div>
                </Link>
              ))}
            </div>
            <div className="stack">
              {data.funds.length > 0 && (
                <div className="card">
                  <div className="card-head"><h2>Petty cash</h2><Link href="/petty-cash" className="small">Open</Link></div>
                  {data.funds.map((f) => (
                    <Link key={f.id} href={`/petty-cash/${f.id}`} className="list-item">
                      <div className="avatar"><Icon name="wallet" size={18} /></div>
                      <div className="grow"><div style={{ fontWeight: 600 }}>{f.name}</div><div className="tiny muted">Paid out this month {money(f.paidOutMonth)}</div></div>
                      <div className="right"><div className="num" style={{ fontWeight: 700, color: f.lowThreshold > 0 && f.balance <= f.lowThreshold ? 'var(--red)' : undefined }}>{money(f.balance)}</div>
                        {f.lowThreshold > 0 && f.balance <= f.lowThreshold && <span className="badge t-red">Low</span>}</div>
                    </Link>
                  ))}
                </div>
              )}
              <div className="card">
                <div className="card-head"><h2>Total per year</h2></div>
                {data.years.length === 0 ? <div className="card-pad muted small">Nothing approved yet.</div> : (
                  <table className="table"><tbody>
                    {data.years.map((y) => (
                      <tr key={y.year} className="click" onClick={() => setPeriod({ key: 'custom', from: `${y.year}-01-01`, to: `${y.year}-12-31` })}>
                        <td style={{ fontWeight: 600 }}>{y.year}</td><td className="muted small">{y.claims} claims</td><td className="right num" style={{ fontWeight: 650 }}>{money(y.total)}</td>
                      </tr>
                    ))}
                  </tbody></table>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
