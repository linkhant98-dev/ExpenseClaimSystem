'use client';
import { Suspense } from 'react';
import { BackButton } from '@/components/BackButton';
import { GroupTable } from '@/components/GroupTable';
import { useDash } from '@/components/HomeData';
import { PeriodPicker, monthLabels, monthPeriod, usePeriod } from '@/components/PeriodPicker';
import { Kpi, Loading, MonthBars, useApp } from '@/components/ui';
import { fmtShort } from '@/lib/client';

function Spending() {
  const { money } = useApp();
  const [period, setPeriod] = usePeriod('this_year');
  const { data, error, reload } = useDash(period);
  const nowKey = new Date().toISOString().slice(0, 7);
  const here = data ? data.byMonth.findIndex((m) => m.month === nowKey) : -1;
  return (
    <div className="page stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div className="page-title"><BackButton fallback="/" /><h1>Spending Summary</h1><div className="muted small">{data?.scope === 'company' ? 'Company-wide, by expense date' : 'Your claims, by expense date'}</div></div>
      </div>
      <div className="card card-pad"><PeriodPicker value={period} onChange={setPeriod} /></div>
      {error ? <div className="alert error row between wrap">Could not load spending: {error}<button className="btn sm" onClick={reload}>Try again</button></div> : !data ? <Loading /> : (
        <>
          <div className="grid kpis">
            <Kpi label="Total spending" value={money(data.total + data.pending)} sub="Approved and pending" />
            <Kpi label="Approved" value={money(data.total)} sub="Approved and paid" />
            <Kpi label="Pending" value={money(data.pending)} sub="Waiting for approval" />
          </div>
          <div className="card card-pad">
            <div className="row between wrap">
              <h2>Monthly spending</h2>
              <div className="legend"><span><i style={{ background: 'var(--chart-1)' }} />Approved</span><span><i style={{ background: 'var(--chart-2)' }} />Pending</span></div>
            </div>
            {data.byMonth.some((m) => m.spent || m.pending)
              ? <MonthBars data={data.byMonth.map((m) => ({ a: m.spent, b: m.pending }))} labels={monthLabels(data.byMonth.map((m) => m.month))} fmt={fmtShort} highlight={here >= 0 ? here : undefined} onPick={(i) => setPeriod(monthPeriod(data.byMonth[i].month))} />
              : <div className="muted small" style={{ padding: '24px 0' }}>No spending in this period.</div>}
            <div className="tiny muted">Tap a month to see it on its own.</div>
          </div>
          <div className="grid two" style={{ alignItems: 'start' }}>
            <GroupTable groups={data.byGroup} money={money} />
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
        </>
      )}
    </div>
  );
}
export default function SpendingPage() { return <Suspense fallback={<Loading />}><Spending /></Suspense>; }
