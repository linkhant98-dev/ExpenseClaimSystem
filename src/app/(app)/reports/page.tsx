'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Empty, Icon, Kpi, Loading, MonthBars, StatusBadge, useApp, useLoad } from '@/components/ui';
import { api, fmtDate, fmtShort, MONTHS, MONTHS_LONG, downloadUrl } from '@/lib/client';
import { downloadReceiptsZip } from '@/lib/receipts';
import type { ClaimStatus, PublicUser } from '@/lib/types';

interface G { name: string; total: number; count: number; budget?: number | null }
interface Report {
  total: number; claims: number; byMonth: { month: number; total: number; count: number }[];
  byCategory: G[]; byEmployee: G[]; byDepartment: G[];
  rows: { id: string; date: string; claimId: string; claimNo: string; title: string; employee: string; category: string; description: string; amount: number; status: ClaimStatus }[];
}

export default function Reports() {
  const { money, toast, can } = useApp();
  const mgr = can('report.view_all');
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(0);
  const [basis, setBasis] = useState('spent');
  const [userId, setUserId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [cats, setCats] = useState<{ id: string; name: string }[]>([]);
  const [zip, setZip] = useState('');
  const qs = `year=${year}&month=${month || ''}&basis=${basis}&userId=${userId}&categoryId=${categoryId}`;
  const { data, error } = useLoad(() => api<Report>(`reports?${qs}`), [qs]);

  useEffect(() => {
    api<{ categories: { id: string; name: string }[] }>('categories?all=1').then((r) => setCats(r.categories)).catch(() => {});
    if (mgr) api<{ users: PublicUser[] }>('users').then((r) => setUsers(r.users)).catch(() => {});
  }, [mgr]);

  const period = month ? `${MONTHS_LONG[month - 1]} ${year}` : String(year);

  /** The selected month or year: Excel summary plus every receipt, built in the browser (no server size limit). */
  const downloadZip = async () => {
    setZip('Preparing…');
    try {
      const name = `expense-record-${month ? `${year}-${String(month).padStart(2, '0')}` : year}.zip`;
      const r = await downloadReceiptsZip(qs, name, (msg, pct) => setZip(`${msg.replace('…', '')} ${pct}%`));
      toast(`Downloaded ${r.receipts} receipt(s) + Excel`);
    } catch (e) { toast((e as Error).message); } finally { setZip(''); }
  };

  const years = Array.from({ length: 6 }, (_, i) => now.getFullYear() - i);

  return (
    <div className="page stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div><h1>Reports</h1><div className="muted small">{mgr ? 'Company expenses' : 'Your expenses'} · {period} · by expense date</div></div>
        <div className="row wrap">
          <button className="btn" onClick={() => downloadUrl(`/api/reports/xlsx?${qs}`, 'expenses.xlsx').catch((e) => toast(e.message))}><Icon name="download" /> Excel</button>
          <button className="btn primary" onClick={downloadZip} disabled={!!zip}><Icon name="download" /> {zip || `Receipts + Excel (.zip)`}</button>
        </div>
      </div>

      <div className="card card-pad">
        <div className="form-grid" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(150px, 1fr))` }}>
          <label className="field">Year<select className="input" value={year} onChange={(e) => setYear(Number(e.target.value))}>{years.map((y) => <option key={y}>{y}</option>)}</select></label>
          <label className="field">Month<select className="input" value={month} onChange={(e) => setMonth(Number(e.target.value))}><option value={0}>Whole year</option>{MONTHS_LONG.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></label>
          <label className="field">Include<select className="input" value={basis} onChange={(e) => setBasis(e.target.value)}>
            <option value="spent">Approved + paid</option><option value="paid">Paid only</option><option value="pending">Pending only</option><option value="all">All submitted</option>
          </select></label>
          {mgr && <label className="field">Employee<select className="input" value={userId} onChange={(e) => setUserId(e.target.value)}><option value="">Everyone</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>}
          <label className="field">Category<select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}><option value="">All categories</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        </div>
        <div className="tiny muted" style={{ marginTop: 10 }}>Tip: tap a bar to see one month. For any other date range, use <b>Settings → Download receipts</b>{mgr ? '' : ' (finance/admin)'}.</div>
      </div>

      {error && <div className="alert error">{error}</div>}
      {!data ? <Loading /> : (
        <>
          <div className="grid kpis">
            <Kpi label={`Total · ${period}`} value={money(data.total)} />
            <Kpi label="Claims" value={data.claims} sub={`${data.rows.length} item(s)`} />
            <Kpi label="Average per month" value={money(month ? data.total : data.total / Math.max(1, year === now.getFullYear() ? now.getMonth() + 1 : 12))} />
            <Kpi label="Top category" value={data.byCategory[0]?.name ?? '—'} sub={data.byCategory[0] ? money(data.byCategory[0].total) : ''} />
          </div>

          {!month && (
            <div className="card card-pad">
              <h2>By month</h2>
              <MonthBars data={data.byMonth.map((m) => ({ a: m.total }))} labels={MONTHS} fmt={fmtShort} onPick={(i) => setMonth(i + 1)} />
            </div>
          )}

          <div className="grid halves">
            <Breakdown title="By category" rows={data.byCategory} money={money} budgets={!month} />
            <Breakdown title={mgr ? 'By employee' : 'By department'} rows={mgr ? data.byEmployee : data.byDepartment} money={money} />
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
                        <td className="small">{r.category}</td>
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
