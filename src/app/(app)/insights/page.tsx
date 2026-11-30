'use client';
import Link from 'next/link';
import { useState } from 'react';
import { PeriodPicker, initialPeriod, monthLabels, monthPeriod, type Period } from '@/components/PeriodPicker';
import { Empty, Icon, Kpi, Loading, useApp, useLoad } from '@/components/ui';
import { api, downloadUrl, fmtDate, fmtShort } from '@/lib/client';
import type { Insights } from '@/lib/insights';
import { BackButton } from '@/components/BackButton';

/* Insights: trends against the previous period and last year, where the money goes, approval speed and bottlenecks,
   budget forecasts, project burn, cash advances, petty cash, and claims worth a second look.
   Charts are one hue; last year is a thin ink tick; every bar has a hover tooltip and every chart has a table view. */

const delta = (c: number | null | undefined, prevLabel: string) =>
  c === null || c === undefined ? `no spending in ${prevLabel}` : `${c >= 0 ? '▲' : '▼'} ${Math.abs(c * 100).toFixed(1)}% vs ${prevLabel}`;
const shortDelta = (c: number | null | undefined) => (c === null || c === undefined ? 'new' : `${c >= 0 ? '▲' : '▼'} ${Math.abs(c * 100).toFixed(0)}%`);
const hours = (h: number | null) => (h === null ? '—' : h < 48 ? `${h.toFixed(1)} h` : `${(h / 24).toFixed(1)} days`);

export default function InsightsPage() {
  const { money, toast } = useApp();
  const [period, setPeriod] = useState<Period>(() => initialPeriod('this_year'));
  const [department, setDepartment] = useState('');
  const [projectId, setProjectId] = useState('');
  const [group, setGroup] = useState('');
  const qs = `from=${period.from}&to=${period.to}&department=${encodeURIComponent(department)}&projectId=${projectId}&group=${encodeURIComponent(group)}`;
  const { data: d, error } = useLoad(() => api<Insights>(`insights?${qs}`), [qs]);
  const prevLabel = d ? `${fmtDate(d.prev.from)} – ${fmtDate(d.prev.to)}` : '';
  const filtered = !!(department || projectId || group);

  return (
    <div className="page stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div className="page-title"><BackButton fallback="/more" mobileOnly /><h1>Insights</h1><div className="muted small">{d?.company === false ? 'Your own spending and requests' : 'Trends, where the money goes, approval speed, budgets and things to check'}</div></div>
        <button className="btn" onClick={() => downloadUrl(`/api/insights/xlsx?${qs}`, 'Insights.xlsx').catch((e) => toast(e.message))}><Icon name="download" /> Excel</button>
      </div>

      {/* Filters, one row above the charts */}
      <div className="card card-pad stack">
        <PeriodPicker value={period} onChange={setPeriod} />
        {d && (
          <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
            {d.company && <label className="field">Department<select className="input" value={department} onChange={(e) => setDepartment(e.target.value)}><option value="">All departments</option>{d.options.departments.map((x) => <option key={x}>{x}</option>)}</select></label>}
            {d.company && d.options.projects.length > 0 && <label className="field">Project<select className="input" value={projectId} onChange={(e) => setProjectId(e.target.value)}><option value="">All projects</option>{d.options.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
            <label className="field">Category group<select className="input" value={group} onChange={(e) => setGroup(e.target.value)}><option value="">All groups</option>{d.options.groups.map((x) => <option key={x}>{x}</option>)}</select></label>
            {filtered && <div className="field" style={{ justifyContent: 'flex-end' }}><button className="btn ghost" onClick={() => { setDepartment(''); setProjectId(''); setGroup(''); }}>Clear filters</button></div>}
          </div>
        )}
      </div>

      {error && <div className="alert error">{error}</div>}
      {!d ? <Loading /> : (
        <>
          <div className="grid kpis">
            <div className="card kpi"><div className="label">Spent in period</div><div className="value">{money(d.headline.spent)}</div><div className="delta">{delta(d.headline.change, prevLabel)}</div></div>
            <Kpi label="Claims" value={d.headline.claims} sub={`average ${money(Math.round(d.headline.avgClaim))} · ${d.headline.lines} lines`} />
            <Kpi label="Time to approve" value={hours(d.headline.avgApprovalHours)} sub={d.headline.avgPayDays === null ? 'submit → final approval' : `then ${d.headline.avgPayDays.toFixed(1)} days to pay`} />
            <Kpi label="Rejected" value={d.headline.rejectionRate === null ? '—' : `${(d.headline.rejectionRate * 100).toFixed(1)}%`} sub={`${d.headline.rejectedCount} of ${d.headline.rejectedCount + d.headline.approvedCount} decided`} />
            <Kpi label="Waiting for approval" value={money(d.headline.pending)} sub={`${d.headline.pendingCount} claim(s) now`} href="/approvals" />
            <Kpi label="Advances outstanding" value={money(d.advances.outstandingTotal)} sub={`${d.advances.outstandingCount} not settled`} href="/advances?status=paid" />
          </div>

          <Card title="Monthly spending" sub="Bars: this period · tick: same month last year" table={
            <SimpleTable head={['Month', 'Spent', 'Last year', 'Change']} rows={d.trend.map((t) => [t.month, money(t.total), money(t.lastYear), t.lastYear ? shortDelta((t.total - t.lastYear) / t.lastYear) : '—'])} />
          }>
            <div className="ins-legend" style={{ marginBottom: 6 }}><span><i className="sw-bar" />This period</span><span><i className="sw-tick" />Same month last year</span></div>
            <TrendChart data={d.trend} money={money} onPick={(m) => setPeriod(monthPeriod(m))} />
          </Card>

          <div className="grid two" style={{ alignItems: 'start' }}>
            <Card title="Where the money goes" sub={`Category groups · change vs ${prevLabel}`} table={
              <SimpleTable head={['Group', 'This period', 'Previous', 'Change', 'Claims']} rows={d.groups.map((g) => [g.name, money(g.total), money(g.prev), shortDelta(g.change), g.claims])} />
            }>
              {d.groups.length ? <Ranked rows={d.groups.map((g) => ({ name: g.name, value: g.total, note: shortDelta(g.change), tip: `${g.name}\n${money(g.total)} (previous ${money(g.prev)})\n${g.claims} claim(s)`, onClick: () => setGroup(g.name) }))} money={money} /> : <Empty icon="chart">No spending in this period.</Empty>}
            </Card>
            {d.company ? (
              <Card title="Departments" sub="Spent, and per person (active people)" table={
                <SimpleTable head={['Department', 'This period', 'Previous', 'Change', 'People', 'Per person']} rows={d.departments.map((g) => [g.name, money(g.total), money(g.prev), shortDelta(g.change), g.people, g.perPerson === null ? '—' : money(Math.round(g.perPerson))])} />
              }>
                {d.departments.length ? <Ranked rows={d.departments.map((g) => ({ name: g.name, value: g.total, note: g.perPerson === null ? shortDelta(g.change) : `${fmtShort(g.perPerson)}/person`, tip: `${g.name}\n${money(g.total)} · ${shortDelta(g.change)}\n${g.people} people`, onClick: g.name !== '—' ? () => setDepartment(g.name) : undefined }))} money={money} /> : <Empty icon="chart">No spending in this period.</Empty>}
              </Card>
            ) : (
              <Card title="Claim sizes" sub="How many claims of each size" table={<SimpleTable head={['Size', 'Claims', 'Total']} rows={d.sizes.map((s) => [s.label, s.count, money(s.total)])} />}>
                <Columns rows={d.sizes.map((s) => ({ label: s.label, value: s.count, tip: `${s.label}\n${s.count} claim(s) · ${money(s.total)}` }))} />
              </Card>
            )}
          </div>

          {d.company && (
            <div className="grid two" style={{ alignItems: 'start' }}>
              <Card title="Top spenders" sub="People with the most approved spending" table={
                <SimpleTable head={['Person', 'This period', 'Previous', 'Change', 'Claims']} rows={d.people.map((g) => [g.name, money(g.total), money(g.prev), shortDelta(g.change), g.claims])} />
              }>
                {d.people.length ? <Ranked rows={d.people.slice(0, 10).map((g) => ({ name: g.name, value: g.total, note: `${g.claims} claims`, tip: `${g.name}\n${money(g.total)} · ${shortDelta(g.change)}\n${g.claims} claim(s), average ${money(Math.round(g.total / Math.max(1, g.claims)))}` }))} money={money} /> : <Empty icon="user">No spending in this period.</Empty>}
              </Card>
              <Card title="Claim sizes" sub="How many claims of each size" table={<SimpleTable head={['Size', 'Claims', 'Total']} rows={d.sizes.map((s) => [s.label, s.count, money(s.total)])} />}>
                <Columns rows={d.sizes.map((s) => ({ label: s.label, value: s.count, tip: `${s.label}\n${s.count} claim(s) · ${money(s.total)}` }))} />
              </Card>
            </div>
          )}

          <div className="grid two" style={{ alignItems: 'start' }}>
            <Card title="Waiting for approval" sub="Requests waiting now, by how long" table={<SimpleTable head={['Waiting', 'Requests', 'Amount']} rows={d.aging.map((a) => [a.label, a.count, money(a.total)])} />}>
              <Columns rows={d.aging.map((a) => ({ label: a.label, value: a.count, tip: `${a.label}\n${a.count} request(s) · ${money(a.total)}` }))} />
              {d.oldest.length > 0 && (
                <div className="stack-sm" style={{ marginTop: 12 }}>
                  <div className="tiny muted" style={{ fontWeight: 650, textTransform: 'uppercase' }}>Waiting longest</div>
                  {d.oldest.map((o) => (
                    <Link key={o.id} href={`/claims/${o.id}`} className="row between small" style={{ gap: 8 }}>
                      <span className="ellipsis"><b>{o.claimNo}</b> {o.employee} · <span className="muted">{o.waitingFor}</span></span>
                      <span className="num nowrap">{money(o.total)} · <b>{o.days} d</b></span>
                    </Link>
                  ))}
                </div>
              )}
            </Card>
            {d.company ? (
              <Card title="Approval speed" sub="Time each approver takes, from when it reached them" table={
                <SimpleTable head={['Approver', 'Approvals', 'Average', 'Median', 'Longest']} rows={d.approvers.map((a) => [a.name, a.approvals, hours(a.avgHours), hours(a.medianHours), hours(a.maxHours)])} />
              }>
                {d.approvers.length ? <Ranked rows={d.approvers.map((a) => ({ name: a.name, value: a.avgHours, label: hours(a.avgHours), note: `${a.approvals} approvals`, tip: `${a.name}\naverage ${hours(a.avgHours)}, median ${hours(a.medianHours)}\nlongest ${hours(a.maxHours)} · ${a.approvals} approvals` }))} money={money} /> : <Empty icon="check">No approvals in this period.</Empty>}
              </Card>
            ) : (
              <Card title="By day of the week" sub="When expenses happen" table={<SimpleTable head={['Day', 'Lines', 'Spent']} rows={d.weekdays.map((w) => [w.label, w.count, money(w.total)])} />}>
                <Columns rows={d.weekdays.map((w) => ({ label: w.label, value: w.total, tip: `${w.label}\n${money(w.total)} · ${w.count} line(s)` }))} />
              </Card>
            )}
          </div>

          {d.company && d.budgets.length > 0 && (
            <Card title={`Budgets ${d.to.slice(0, 4)}: forecast for the year`} sub="Spent so far, and where the current pace ends the year" table={
              <SimpleTable head={['Category', 'Budget', 'Spent', 'Used', 'Forecast', 'Forecast use']} rows={d.budgets.map((b) => [b.name, money(b.budget), money(b.spent), `${Math.round(b.used * 100)}%`, money(Math.round(b.forecast)), `${Math.round(b.forecastUse * 100)}%`])} />
            }>
              <div className="stack-sm">
                {d.budgets.map((b) => (
                  <div key={b.name} data-tip={`${b.name}\nspent ${money(b.spent)} of ${money(b.budget)}\nforecast ${money(Math.round(b.forecast))} (${Math.round(b.forecastUse * 100)}%)`}>
                    <div className="row between small"><span className="ellipsis">{b.name}</span><span className="nowrap"><span className="num" style={{ fontWeight: 600 }}>{Math.round(b.used * 100)}%</span> <span className="muted">used · forecast {Math.round(b.forecastUse * 100)}%</span>{b.forecastUse > 1 && <span className="badge t-red" style={{ marginLeft: 6 }}>Over budget</span>}</span></div>
                    <div className={`meter${b.used > 1 ? ' over' : ''}`} style={{ position: 'relative' }}>
                      <div style={{ width: `${Math.min(100, b.used * 100)}%` }} />
                      <span className="ins-tick" style={{ left: `${Math.min(100, b.forecastUse * 100)}%`, top: -3, width: 2, height: 'calc(100% + 6px)', transform: 'none', background: 'var(--text)' }} aria-hidden />
                    </div>
                  </div>
                ))}
                <div className="ins-legend"><span><i className="sw-bar" />Spent so far</span><span><i className="sw-tick" style={{ width: 2, height: 10 }} />Forecast at the current pace</span></div>
              </div>
            </Card>
          )}

          {d.company && d.projects.length > 0 && (
            <Card title="Projects: budget and burn" sub="Burn = average monthly spend over the last 90 days" table={
              <SimpleTable head={['Project', 'Budget', 'Spent', 'Used', 'Burn / month', 'Months left']} rows={d.projects.map((p) => [`${p.code ? `${p.code} ` : ''}${p.name}`, p.budget === null ? '—' : money(p.budget), money(p.spent), p.used === null ? '—' : `${Math.round(p.used * 100)}%`, money(Math.round(p.burn)), p.monthsLeft === null ? '—' : p.monthsLeft.toFixed(1)])} />
            }>
              <div className="table-wrap"><table className="table">
                <thead><tr><th>Project</th><th style={{ minWidth: 160 }}>Budget used</th><th className="right">Burn / month</th><th className="right">Months left</th></tr></thead>
                <tbody>{d.projects.map((p) => (
                  <tr key={p.id}>
                    <td><Link href={`/projects/${p.id}`} style={{ fontWeight: 600 }}>{p.name}</Link><div className="tiny muted">{p.code}</div></td>
                    <td>{p.used === null ? <span className="muted small">No budget · {money(p.spent)} spent</span> : <><div className="row between small"><span className="num">{money(p.spent)}</span><span className="muted">{Math.round(p.used * 100)}%</span></div><div className={`meter${p.used > 1 ? ' over' : ''}`}><div style={{ width: `${Math.min(100, p.used * 100)}%` }} /></div></>}</td>
                    <td className="right num">{money(Math.round(p.burn))}</td>
                    <td className="right num">{p.monthsLeft === null ? '—' : p.monthsLeft < 0 ? <span className="badge t-red">Over</span> : p.monthsLeft.toFixed(1)}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            </Card>
          )}

          <div className="grid two" style={{ alignItems: 'start' }}>
            <Card title="Cash advances" sub="Outstanding now, by how long since disbursed" table={<SimpleTable head={['Outstanding', 'Advances', 'Amount']} rows={d.advances.aging.map((a) => [a.label, a.count, money(a.total)])} />}>
              <Columns rows={d.advances.aging.map((a) => ({ label: a.label, value: a.total, tip: `${a.label}\n${a.count} advance(s) · ${money(a.total)}` }))} />
              <div className="grid kpis" style={{ marginTop: 12 }}>
                <Kpi label="Days to settle" value={d.advances.avgSettleDays === null ? '—' : d.advances.avgSettleDays.toFixed(1)} sub={`${d.advances.settledCount} settled in period`} />
                <Kpi label="Returned by staff" value={money(d.advances.returned)} sub={`extra paid ${money(d.advances.extraPaid)}`} />
              </div>
              {d.advances.oldest.length > 0 && <div className="stack-sm" style={{ marginTop: 8 }}>
                {d.advances.oldest.map((a) => <Link key={a.id} href={`/claims/${a.id}`} className="row between small"><span className="ellipsis"><b>{a.advanceNo}</b> {a.employee}</span><span className="num nowrap">{money(a.total)} · <b>{a.days} d</b></span></Link>)}
              </div>}
            </Card>
            {d.funds.length > 0 ? (
              <Card title="Petty cash runway" sub="Balance ÷ average monthly payouts (last 90 days)" table={<SimpleTable head={['Fund', 'Balance', 'Paid out / month', 'Months left']} rows={d.funds.map((f) => [f.name, money(f.balance), money(Math.round(f.burn)), f.monthsLeft === null ? '—' : f.monthsLeft.toFixed(1)])} />}>
                <Ranked rows={d.funds.map((f) => ({ name: f.name, value: f.monthsLeft ?? 0, label: f.monthsLeft === null ? 'no payouts' : `${f.monthsLeft.toFixed(1)} months`, note: money(f.balance), tip: `${f.name}\nbalance ${money(f.balance)}\npaid out ${money(Math.round(f.burn))} a month` }))} money={money} />
              </Card>
            ) : (
              <Card title="By day of the week" sub="When expenses happen" table={<SimpleTable head={['Day', 'Lines', 'Spent']} rows={d.weekdays.map((w) => [w.label, w.count, money(w.total)])} />}>
                <Columns rows={d.weekdays.map((w) => ({ label: w.label, value: w.total, tip: `${w.label}\n${money(w.total)} · ${w.count} line(s)` }))} />
              </Card>
            )}
          </div>

          {d.company && (
            <Card title="By day of the week" sub="When expenses happen (weekend spending stands out here)" table={<SimpleTable head={['Day', 'Lines', 'Spent']} rows={d.weekdays.map((w) => [w.label, w.count, money(w.total)])} />}>
              <Columns rows={d.weekdays.map((w) => ({ label: w.label, value: w.total, tip: `${w.label}\n${money(w.total)} · ${w.count} line(s)` }))} />
            </Card>
          )}

          <Flags d={d} money={money} />
        </>
      )}
    </div>
  );
}

/* ---------- building blocks ---------- */
function Card({ title, sub, table, children }: { title: string; sub?: string; table?: React.ReactNode; children: React.ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <div className="card">
      <div className="card-head" style={{ alignItems: 'flex-start' }}>
        <div><h2>{title}</h2>{sub && <div className="tiny muted" style={{ marginTop: 2 }}>{sub}</div>}</div>
        {table && <button className="btn ghost sm" onClick={() => setAsTable(!asTable)} aria-pressed={asTable}>{asTable ? 'Chart' : 'Table'}</button>}
      </div>
      <div className="card-pad">{asTable ? table : children}</div>
    </div>
  );
}

function SimpleTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="table-wrap"><table className="table">
      <thead><tr>{head.map((h, i) => <th key={h} className={i ? 'right' : ''}>{h}</th>)}</tr></thead>
      <tbody>{rows.length ? rows.map((r, i) => <tr key={i}>{r.map((c, k) => <td key={k} className={k ? 'right num' : ''}>{c}</td>)}</tr>) : <tr><td colSpan={head.length} className="muted small">Nothing in this period.</td></tr>}</tbody>
    </table></div>
  );
}

/** Monthly bars with a tick for the same month last year. Click a month to look at it alone. */
function TrendChart({ data, money, onPick }: { data: Insights['trend']; money: (n: number) => string; onPick: (m: string) => void }) {
  const max = Math.max(1, ...data.map((d) => Math.max(d.total, d.lastYear)));
  const labels = monthLabels(data.map((d) => d.month));
  const step = data.length > 14 ? Math.ceil(data.length / 12) : 1;
  return (
    <div className="ins-bars" role="img" aria-label="Monthly spending compared with last year">
      {data.map((d, i) => (
        <div key={d.month} className="ins-col" tabIndex={0} onClick={() => onPick(d.month)} style={{ cursor: 'pointer' }}
          data-tip={`${labels[i]}\n${money(d.total)}\nlast year ${money(d.lastYear)}${d.lastYear ? ` (${d.total >= d.lastYear ? '+' : '−'}${Math.abs(((d.total - d.lastYear) / d.lastYear) * 100).toFixed(0)}%)` : ''}`}>
          <div className="ins-plot">
            <div className="ins-bar" style={{ height: `${(d.total / max) * 100}%` }} />
            {d.lastYear > 0 && <span className="ins-tick" style={{ bottom: `calc(${(d.lastYear / max) * 100}% - 1px)` }} />}
          </div>
          <div className="ins-x">{i % step === 0 ? labels[i] : ''}</div>
        </div>
      ))}
    </div>
  );
}

/** Vertical bars for a few buckets (one hue), each with a hover tooltip and its value on top. */
function Columns({ rows }: { rows: { label: string; value: number; tip: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="ins-bars" style={{ height: 160 }} role="img" aria-label={rows.map((r) => `${r.label}: ${r.value}`).join(', ')}>
      {rows.map((r) => (
        <div key={r.label} className="ins-col" tabIndex={0} data-tip={r.tip}>
          <div className="ins-plot" style={{ flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center' }}>
            <div className="tiny muted num" style={{ marginBottom: 3 }}>{r.value ? fmtShort(r.value) : ''}</div>
            <div className="ins-bar" style={{ height: `${(r.value / max) * 85}%` }} />
          </div>
          <div className="ins-x" title={r.label}>{r.label}</div>
        </div>
      ))}
    </div>
  );
}

/** Ranked horizontal bars, largest first, one hue. Click a row to filter by it (where offered). */
function Ranked({ rows, money }: { rows: { name: string; value: number; label?: string; note?: string; tip: string; onClick?: () => void }[]; money: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="rank">
      {rows.map((r) => (
        <div key={r.name} className="rank-row">
          <span className="name" title={r.name}>{r.onClick ? <button className="linklike" onClick={r.onClick} title={`Show only ${r.name}`}>{r.name}</button> : r.name}</span>
          <div className="track" data-tip={r.tip} tabIndex={0}><div className="fill" style={{ width: `${(r.value / max) * 100}%` }} /></div>
          <span className="val num nowrap">{r.label ?? money(r.value)}</span>
          <span className="delta">{r.note}</span>
        </div>
      ))}
    </div>
  );
}

/** Claims worth a second look. */
function Flags({ d, money }: { d: Insights; money: (n: number) => string }) {
  const f = d.flags;
  const n = f.duplicates.length + f.large.length + f.noReceipt.length + f.ownApproved.length;
  return (
    <div className="card">
      <div className="card-head"><div><h2>Worth a second look</h2><div className="tiny muted" style={{ marginTop: 2 }}>Not errors: patterns that are worth checking</div></div><span className="badge t-amber">{n} found</span></div>
      {n === 0 ? <Empty icon="check">Nothing unusual in this period.</Empty> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Check</th><th>Claim</th><th>Employee</th><th>Detail</th><th className="right">Amount</th></tr></thead>
          <tbody>
            {f.duplicates.map((x, i) => <tr key={`d${i}`}><td><span className="badge t-amber">Possible duplicate</span></td><td className="nowrap"><Link href={`/claims/${x.claimId}`}>{x.claimNo}</Link></td><td className="small">{x.employee}</td><td className="small">{x.description} on {fmtDate(x.date)}; same amount in <Link href={`/claims/${x.otherId}`}>{x.otherNo}</Link> ({fmtDate(x.otherDate)})</td><td className="right num">{money(x.amount)}</td></tr>)}
            {f.large.map((x, i) => <tr key={`l${i}`}><td><span className="badge t-blue">Unusually large</span></td><td className="nowrap"><Link href={`/claims/${x.claimId}`}>{x.claimNo}</Link></td><td className="small">{x.employee}</td><td className="small">{x.description}: {x.times.toFixed(1)}× the usual {x.category} line ({money(Math.round(x.median))})</td><td className="right num">{money(x.amount)}</td></tr>)}
            {f.noReceipt.map((x, i) => <tr key={`r${i}`}><td><span className="badge t-gray">No receipt</span></td><td className="nowrap"><Link href={`/claims/${x.claimId}`}>{x.claimNo}</Link></td><td className="small">{x.employee}</td><td className="small">{x.title} (100,000 or more with no file attached)</td><td className="right num">{money(x.total)}</td></tr>)}
            {f.ownApproved.map((x, i) => <tr key={`o${i}`}><td><span className="badge t-gray">Own approval</span></td><td className="nowrap"><Link href={`/claims/${x.claimId}`}>{x.claimNo}</Link></td><td className="small">{x.employee}</td><td className="small">{x.title} (approved by the requester)</td><td className="right num">{money(x.total)}</td></tr>)}
          </tbody>
        </table></div>
      )}
    </div>
  );
}
