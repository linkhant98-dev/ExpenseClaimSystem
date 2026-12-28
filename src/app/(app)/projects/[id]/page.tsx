'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { GroupTable, type GroupTotal } from '@/components/GroupTable';
import { PeriodPicker, ALL_TIME, monthLabels, monthPeriod, type Period } from '@/components/PeriodPicker';
import { BudgetBar, PROJECT_STATUS, ProjectDialog } from '@/components/ProjectDialog';
import { Empty, Icon, Kpi, Loading, MonthBars, StatusBadge, useApp, useLoad } from '@/components/ui';
import { api, downloadUrl, fmtDate, fmtShort } from '@/lib/client';
import type { ClaimStatus, Project } from '@/lib/types';
import { BackButton } from '@/components/BackButton';

interface ProjectClaim {
  id: string; claimNo: string; title: string; employee: string; date: string;
  allocatedAmount: number; total: number; status: ClaimStatus; source: string;
}

interface Detail {
  project: Project; from: string; to: string; spentInPeriod: number; pendingInPeriod: number; cashBookInPeriod: number;
  byMonth: { month: string; total: number }[]; byGroup: GroupTotal[]; byPerson: { name: string; total: number }[];
  claims: ProjectClaim[];
  lines: { id: string; date: string; claimId: string; claimNo: string; title: string; employee: string; category: string; group: string; description: string; invoiceNo: string; amount: number; status: ClaimStatus; source: string }[];
  advances: { id: string; advanceNo: string; title: string; employee: string; status: ClaimStatus; amount: number; requested: string; disbursed: string | null; settleId: string | null; settleNo: string; expenses: number | null }[];
}

const CLAIM_STATUS_FILTERS: { key: 'all' | ClaimStatus; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'submitted', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'paid', label: 'Paid' },
  { key: 'draft', label: 'Draft' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'cancelled', label: 'Cancelled' },
];

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { money, can, toast } = useApp();
  const [period, setPeriod] = useState<Period>(ALL_TIME);
  const qs = `from=${period.from}&to=${period.to}`;
  const { data, error, reload } = useLoad(() => api<Detail>(`projects/${id}?${qs}`), [id, qs]);
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<'claims' | 'lines' | 'advances'>('claims');
  const [statusFilter, setStatusFilter] = useState<'all' | ClaimStatus>('all');

  if (error) return <div className="page"><div className="alert error">{error}</div></div>;
  if (!data) return <Loading />;
  const p = data.project;
  const left = p.budget != null ? p.budget - p.spent : null;
  const outstanding = data.advances.filter((a) => a.status === 'paid');
  const visibleClaims = statusFilter === 'all' ? data.claims : data.claims.filter((c) => c.status === statusFilter);
  const claimsSpent = visibleClaims.filter((c) => c.status === 'approved' || c.status === 'paid').reduce((s, c) => s + c.allocatedAmount, 0);
  const claimsPending = visibleClaims.filter((c) => c.status === 'submitted').reduce((s, c) => s + c.allocatedAmount, 0);

  return (
    <div className="page stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <BackButton fallback="/projects" />
          <div>
            <div className="row wrap" style={{ gap: 8 }}><h1>{p.name}</h1><span className={`badge ${PROJECT_STATUS[p.status][1]}`}>{PROJECT_STATUS[p.status][0]}</span></div>
            <div className="muted small">{[p.code, p.client && `Client ${p.client}`, p.managerName && `Manager ${p.managerName}`].filter(Boolean).join(' · ') || 'No details yet'}</div>
            {(p.startDate || p.endDate) && <div className="tiny muted">{p.startDate ? fmtDate(p.startDate) : '…'} – {p.endDate ? fmtDate(p.endDate) : 'open'}</div>}
          </div>
        </div>
        <div className="row wrap">
          <button className="btn" onClick={() => downloadUrl(`/api/projects/${id}/xlsx?${qs}`, `Project ${p.code || p.name}.xlsx`).catch((e) => toast(e.message))}><Icon name="download" /> Excel</button>
          {can('project.manage') && <button className="btn" onClick={() => setEditing(true)}>Edit project</button>}
        </div>
      </div>
      {p.description && <div className="card card-pad small" style={{ whiteSpace: 'pre-wrap' }}>{p.description}</div>}

      <div className="grid kpis">
        <div className="card kpi"><div className="label">Spent vs budget (all time)</div><div className="value">{money(p.spent)}</div><div className="sub"><BudgetBar p={{ ...p, pending: 0 }} money={money} bare /></div></div>
        <Kpi label="Budget left" value={left === null ? '—' : money(left)} sub={p.budget != null ? `of ${money(p.budget)}` : 'No budget set'} />
        <Kpi label="Waiting for approval" value={money(p.pending)} sub="Submitted claim lines" />
        <Kpi label="Advances outstanding" value={money(p.advancesOut)} sub={`${outstanding.length} advance(s) not settled`} />
      </div>
      {left !== null && left < 0 && <div className="alert error">Over budget by {money(-left)}.</div>}

      <div className="card card-pad"><PeriodPicker value={period} onChange={setPeriod} allTime /></div>

      <div className="grid kpis">
        <Kpi label="Spent in period" value={money(data.spentInPeriod)} sub="Approved and paid" />
        <Kpi label="Of which cash book" value={money(data.cashBookInPeriod)} sub="Paid straight from petty cash" />
        <Kpi label="Waiting in period" value={money(data.pendingInPeriod)} />
        <Kpi label="Top spender" value={data.byPerson[0]?.name ?? '—'} sub={data.byPerson[0] ? money(data.byPerson[0].total) : ''} />
      </div>

      <div className="grid two" style={{ alignItems: 'start' }}>
        <div className="card card-pad">
          <h2>By month</h2>
          {data.byMonth.length ? <MonthBars data={data.byMonth.map((m) => ({ a: m.total }))} labels={monthLabels(data.byMonth.map((m) => m.month))} fmt={fmtShort} onPick={(i) => setPeriod(monthPeriod(data.byMonth[i].month))} /> : <div className="muted small">Nothing yet.</div>}
        </div>
        <GroupTable groups={data.byGroup} money={money} />
      </div>

      <div className="card">
        <div className="card-head" style={{ flexWrap: 'wrap', gap: 8 }}>
          <div className="seg">
            <button className={tab === 'claims' ? 'on' : ''} onClick={() => setTab('claims')}>Claims ({data.claims.length})</button>
            <button className={tab === 'lines' ? 'on' : ''} onClick={() => setTab('lines')}>Expense lines ({data.lines.length})</button>
            <button className={tab === 'advances' ? 'on' : ''} onClick={() => setTab('advances')}>Cash advances ({data.advances.length})</button>
          </div>
          {tab === 'claims' && <span className="tiny muted">Linked claims you can view · allocated amount</span>}
          {tab === 'lines' && <span className="tiny muted">Approved, paid and waiting · in period</span>}
          {tab === 'advances' && <span className="tiny muted">All time</span>}
        </div>
        {tab === 'claims' && (
          <>
            <div className="card-pad" style={{ paddingBottom: 0 }}>
              <div className="chips" role="group" aria-label="Filter claims by status">
                {CLAIM_STATUS_FILTERS.map((f) => {
                  const count = f.key === 'all' ? data.claims.length : data.claims.filter((c) => c.status === f.key).length;
                  if (f.key !== 'all' && count === 0 && statusFilter !== f.key) return null;
                  return (
                    <button key={f.key} type="button" className={`chip${statusFilter === f.key ? ' on' : ''}`} onClick={() => setStatusFilter(f.key)}>
                      {f.label} ({count})
                    </button>
                  );
                })}
              </div>
            </div>
            {visibleClaims.length === 0 ? <Empty icon="receipt">No claims linked to this project{statusFilter !== 'all' ? ' with this status' : ''} in the period.</Empty> : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Claim</th><th>Title</th><th>Claimant</th><th>Date</th><th>Status</th><th className="right">Allocated</th></tr></thead>
                  <tbody>
                    {visibleClaims.map((c) => (
                      <tr key={c.id} className="click" onClick={() => router.push(`/claims/${c.id}`)}>
                        <td className="small nowrap">{c.claimNo}</td>
                        <td className="small">
                          <div>{c.title}</div>
                          {c.allocatedAmount !== c.total && <div className="tiny muted">Allocated from {money(c.total)} claim</div>}
                        </td>
                        <td className="small">{c.employee}</td>
                        <td className="small nowrap">{fmtDate(c.date)}</td>
                        <td>{c.source === 'cashbook' ? <span className="badge t-green">Cash book</span> : <StatusBadge status={c.status} />}</td>
                        <td className="right num" style={{ fontWeight: 600 }}>{money(c.allocatedAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr><td colSpan={5}>Spent (approved and paid)</td><td className="right num">{money(claimsSpent)}</td></tr>
                    {claimsPending > 0 && <tr><td colSpan={5} className="muted">Waiting for approval</td><td className="right num muted">{money(claimsPending)}</td></tr>}
                  </tfoot>
                </table>
              </div>
            )}
          </>
        )}
        {tab === 'lines' && (data.lines.length === 0 ? <Empty icon="receipt">No expenses for this project in the period.</Empty> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Date</th><th>Claim</th><th>Employee</th><th>Description</th><th>Status</th><th className="right">Amount</th></tr></thead>
              <tbody>
                {data.lines.map((l) => (
                  <tr key={l.id} className="click" onClick={() => router.push(`/claims/${l.claimId}`)}>
                    <td className="small nowrap">{fmtDate(l.date)}</td>
                    <td className="small nowrap">{l.claimNo}</td>
                    <td className="small">{l.employee}</td>
                    <td className="small"><div>{l.description}</div><div className="tiny muted">{[l.group !== l.category ? `${l.group} › ${l.category}` : l.category, l.invoiceNo && `Inv ${l.invoiceNo}`].filter(Boolean).join(' · ')}</div></td>
                    <td>{l.source === 'cashbook' ? <span className="badge t-green">Cash book</span> : <StatusBadge status={l.status} />}</td>
                    <td className="right num" style={{ fontWeight: 600 }}>{money(l.amount)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={5}>Spent (approved and paid)</td><td className="right num">{money(data.spentInPeriod)}</td></tr></tfoot>
            </table>
          </div>
        ))}
        {tab === 'advances' && (data.advances.length === 0 ? <Empty icon="wallet">No cash advances for this project.</Empty> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Advance</th><th>Employee</th><th>Purpose</th><th>Status</th><th className="right">Amount</th><th>Settled by</th><th className="right">Expenses</th></tr></thead>
              <tbody>
                {data.advances.map((a) => (
                  <tr key={a.id} className="click" onClick={() => router.push(`/claims/${a.id}`)}>
                    <td className="small nowrap">{a.advanceNo}<div className="tiny muted">{fmtDate(a.requested)}</div></td>
                    <td className="small">{a.employee}</td>
                    <td className="small">{a.title}</td>
                    <td><StatusBadge status={a.status} kind="advance" /></td>
                    <td className="right num" style={{ fontWeight: 600 }}>{money(a.amount)}</td>
                    <td className="small">{a.settleId ? <Link href={`/claims/${a.settleId}`} onClick={(e) => e.stopPropagation()}>{a.settleNo}</Link> : '—'}</td>
                    <td className="right num small">{a.expenses !== null ? money(a.expenses) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
      {editing && <ProjectDialog project={p} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reload(); }} />}
    </div>
  );
}
