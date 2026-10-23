'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Empty, Icon, Kpi, Loading, MonthBars, StatusBadge, useApp, useLoad } from '@/components/ui';
import { api, fmtDate, fmtShort, downloadUrl } from '@/lib/client';
import { DemoBar } from '@/components/DemoBar';
import { PeriodPicker, initialPeriod, monthLabels, monthPeriod, type Period } from '@/components/PeriodPicker';
import { downloadReceiptsZip } from '@/lib/receipts';
import type { ClaimStatus, PublicUser } from '@/lib/types';

interface G { name: string; total: number; count: number; budget?: number | null }
export interface GroupTotal { name: string; total: number; count: number; pct: number; categories: { name: string; total: number }[] }
interface Report {
  total: number; claims: number; byMonth: { month: string; total: number; count: number }[];
  advances: { id: string; advanceNo: string; title: string; employee: string; status: ClaimStatus; amount: number; requested: string; disbursed: string | null; settledBy: string; settleClaimId: string | null; expenses: number | null; difference: number | null }[];
  advanceTotals: { issued: number; outstanding: number; settled: number };
  byCategory: G[]; byGroup: GroupTotal[]; byProject: G[]; byEmployee: G[]; byDepartment: G[];
  rows: { id: string; date: string; claimId: string; claimNo: string; title: string; employee: string; category: string; group: string; project: string; source: string; description: string; amount: number; status: ClaimStatus }[];
}

export default function Reports() {
  const { money, toast, can } = useApp();
  const mgr = can('report.view_all');
  const [period, setPeriod] = useState<Period>(() => initialPeriod('this_year'));
  const [basis, setBasis] = useState('spent');
  const [userId, setUserId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [cats, setCats] = useState<{ id: string; name: string }[]>([]);
  const [zip, setZip] = useState('');
  const qs = `from=${period.from}&to=${period.to}&basis=${basis}&userId=${userId}&categoryId=${categoryId}`;
  const { data, error } = useLoad(() => api<Report>(`reports?${qs}`), [qs]);

  useEffect(() => {
    api<{ categories: { id: string; name: string }[] }>('categories?all=1').then((r) => setCats(r.categories)).catch(() => {});
    if (mgr) api<{ users: PublicUser[] }>('users').then((r) => setUsers(r.users)).catch(() => {});
  }, [mgr]);

  const label = `${fmtDate(period.from)} – ${fmtDate(period.to)}`;
  const months = data ? Math.max(1, data.byMonth.length) : 1;

  /** The selected month or year: Excel summary plus every receipt, built in the browser (no server size limit). */
  const downloadZip = async () => {
    setZip('Preparing…');
    try {
      const name = `expense-record_${period.from}_to_${period.to}.zip`;
      const r = await downloadReceiptsZip(qs, name, (msg, pct) => setZip(`${msg.replace('…', '')} ${pct}%`));
      toast(`Downloaded ${r.receipts} receipt(s) + Excel`);
    } catch (e) { toast((e as Error).message); } finally { setZip(''); }
  };

  return (
    <div className="page stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div><h1>Reports</h1><div className="muted small">{mgr ? 'Company expenses' : 'Your expenses'} · {label} · by expense date</div></div>
        <div className="row wrap">
          <button className="btn" onClick={() => downloadUrl(`/api/reports/xlsx?${qs}`, 'expenses.xlsx').catch((e) => toast(e.message))}><Icon name="download" /> Excel</button>
          <button className="btn primary" onClick={downloadZip} disabled={!!zip}><Icon name="download" /> {zip || `Receipts + Excel (.zip)`}</button>
        </div>
      </div>

      <DemoBar />
      <div className="card card-pad stack">
        <PeriodPicker value={period} onChange={setPeriod} />
        <div className="form-grid" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(150px, 1fr))` }}>
          <label className="field">Include<select className="input" value={basis} onChange={(e) => setBasis(e.target.value)}>
            <option value="spent">Approved + paid</option><option value="paid">Paid only</option><option value="pending">Pending only</option><option value="all">All submitted</option>
          </select></label>
          {mgr && <label className="field">Employee<select className="input" value={userId} onChange={(e) => setUserId(e.target.value)}><option value="">Everyone</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>}
          <label className="field">Category<select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}><option value="">All categories</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        </div>
        <div className="tiny muted">Tip: tap a bar to see that month. Cash advances are listed separately below and are not counted as spending.</div>
      </div>

      {error && <div className="alert error">{error}</div>}
      {!data ? <Loading /> : (
        <>
          <div className="grid kpis">
            <Kpi label="Total spent" value={money(data.total)} sub={label} />
            <Kpi label="Claims" value={data.claims} sub={`${data.rows.length} item(s)`} />
            <Kpi label="Average per month" value={money(data.total / months)} sub={`${months} month(s)`} />
            <Kpi label="Top category" value={data.byGroup[0]?.name ?? '—'} sub={data.byGroup[0] ? `${money(data.byGroup[0].total)} · ${(data.byGroup[0].pct * 100).toFixed(1)}%` : ''} />
          </div>

          {data.byMonth.length > 1 && (
            <div className="card card-pad">
              <h2>By month</h2>
              <MonthBars data={data.byMonth.map((m) => ({ a: m.total }))} labels={monthLabels(data.byMonth.map((m) => m.month))} fmt={fmtShort} onPick={(i) => setPeriod(monthPeriod(data.byMonth[i].month))} />
            </div>
          )}

          <div className="grid halves" style={{ alignItems: 'start' }}>
            <GroupTable groups={data.byGroup} money={money} />
            <Breakdown title="By category (budget)" rows={data.byCategory} money={money} budgets={months >= 12} />
          </div>
          <div className="grid halves">
            {data.byProject.length > 0 && <Breakdown title="By project" rows={data.byProject} money={money} />}
            <Breakdown title={mgr ? 'By employee' : 'By department'} rows={mgr ? data.byEmployee : data.byDepartment} money={money} />
          </div>

          <div className="card">
            <div className="card-head"><h2>Cash advances</h2><span className="tiny muted">requested in period · {data.advances.length}</span></div>
            <div className="grid kpis card-pad" style={{ paddingTop: 12 }}>
              <Kpi label="Disbursed" value={money(data.advanceTotals.issued)} />
              <Kpi label="Settled" value={money(data.advanceTotals.settled)} />
              <Kpi label="Outstanding" value={money(data.advanceTotals.outstanding)} sub="disbursed, not settled yet" />
            </div>
            {data.advances.length > 0 && (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Advance</th>{mgr && <th>Employee</th>}<th>Purpose</th><th>Status</th><th className="right">Amount</th><th className="hide-sm">Settled by</th><th className="right hide-sm">Expenses</th><th className="right hide-sm">Difference</th></tr></thead>
                  <tbody>
                    {data.advances.map((a) => (
                      <tr key={a.id}>
                        <td className="small"><Link href={`/claims/${a.id}`}>{a.advanceNo}</Link><div className="tiny muted">{fmtDate(a.requested)}</div></td>
                        {mgr && <td className="small">{a.employee}</td>}
                        <td className="small">{a.title}</td>
                        <td><StatusBadge status={a.status} kind="advance" /></td>
                        <td className="right num" style={{ fontWeight: 600 }}>{money(a.amount)}</td>
                        <td className="small hide-sm">{a.settleClaimId ? <Link href={`/claims/${a.settleClaimId}`}>{a.settledBy}</Link> : '—'}</td>
                        <td className="right num small hide-sm">{a.expenses !== null ? money(a.expenses) : '—'}</td>
                        <td className="right num small hide-sm">{a.difference === null ? '—' : a.difference >= 0 ? `+${money(a.difference)}` : `−${money(-a.difference)}`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <div className="card-head"><h2>Expense items</h2><span className="tiny muted">{data.rows.length}</span></div>
            {data.rows.length === 0 ? <Empty icon="chart">No expenses for this selection.</Empty> : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Date</th><th>Claim</th>{mgr && <th>Employee</th>}<th>Category</th><th>Description</th><th>Status</th><th className="right">Amount</th></tr></thead>
                  <tbody>
                    {data.rows.slice(0, 500).map((r) => (
                      <tr key={r.id}>
                        <td className="small" style={{ whiteSpace: 'nowrap' }}>{fmtDate(r.date)}</td>
                        <td className="small"><Link href={`/claims/${r.claimId}`}>{r.claimNo}</Link></td>
                        {mgr && <td className="small">{r.employee}</td>}
                        <td className="small">{r.group && r.group !== r.category ? <span className="muted">{r.group} › </span> : null}{r.category}{r.project && <div className="tiny muted">Project: {r.project}</div>}</td>
                        <td className="small">{r.description}</td>
                        <td><StatusBadge status={r.status} /></td>
                        <td className="right num" style={{ fontWeight: 600 }}>{money(r.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr><td colSpan={mgr ? 6 : 5}>Total{data.rows.length > 500 ? ' (first 500 rows shown — Excel has all)' : ''}</td><td className="right num">{money(data.total)}</td></tr></tfoot>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** "Categories of expense": each group's total and % mark, opened to show its categories. */
function GroupTable({ groups, money, title = 'Categories of expense' }: { groups: GroupTotal[]; money: (n: number) => string; title?: string }) {
  const [open, setOpen] = useState<string>('');
  const total = groups.reduce((t, g) => t + g.total, 0);
  return (
    <div className="card">
      <div className="card-head"><h2>{title}</h2><span className="num" style={{ fontWeight: 700 }}>{money(total)}</span></div>
      {groups.length === 0 ? <div className="card-pad muted small">Nothing yet.</div> : (
        <table className="table">
          <thead><tr><th>Catagories</th><th className="right">Expense</th><th className="right">% Mark</th></tr></thead>
          <tbody>{groups.map((g) => {
            const many = g.categories.length > 1 || g.categories[0]?.name !== g.name;
            return [
              <tr key={g.name} className={many ? 'click' : ''} onClick={() => many && setOpen(open === g.name ? '' : g.name)}>
                <td><span style={{ fontWeight: 600 }}>{g.name}</span>{many && <span className="tiny muted"> {open === g.name ? '▾' : '▸'} {g.categories.length}</span>}
                  <div className="meter" style={{ marginTop: 4 }}><div style={{ width: `${g.pct * 100}%` }} /></div></td>
                <td className="right num">{money(g.total)}</td><td className="right num">{(g.pct * 100).toFixed(1)}%</td>
              </tr>,
              ...(open === g.name ? g.categories.map((c) => <tr key={`${g.name}/${c.name}`}><td className="small muted" style={{ paddingLeft: 28 }}>{c.name}</td><td className="right num small">{money(c.total)}</td><td className="right num tiny muted">{g.total ? ((c.total / g.total) * 100).toFixed(0) : 0}%</td></tr>) : []),
            ];
          })}</tbody>
          <tfoot><tr><td style={{ fontWeight: 700 }}>Total</td><td className="right num" style={{ fontWeight: 700 }}>{money(total)}</td><td className="right num" style={{ fontWeight: 700 }}>100%</td></tr></tfoot>
        </table>
      )}
    </div>
  );
}

function Breakdown({ title, rows, money, budgets }: { title: string; rows: G[]; money: (n: number) => string; budgets?: boolean }) {
  const max = rows[0]?.total || 1;
  return (
    <div className="card card-pad stack-sm">
      <h2>{title}</h2>
      {rows.length === 0 ? <div className="muted small">Nothing yet.</div> : rows.map((g) => {
        const b = budgets && g.budget ? g.budget : null;
        const pct = b ? (g.total / b) * 100 : (g.total / max) * 100;
        return (
          <div key={g.name}>
            <div className="row between small"><span className="ellipsis">{g.name} <span className="muted">· {g.count}</span></span><span className="num" style={{ fontWeight: 600 }}>{money(g.total)}</span></div>
            <div className={`meter${b && g.total > b ? ' over' : ''}`}><div style={{ width: `${Math.min(100, pct)}%` }} /></div>
            {b ? <div className="tiny muted">{Math.round(pct)}% of yearly budget {money(b)}</div> : null}
          </div>
        );
      })}
    </div>
  );
}
