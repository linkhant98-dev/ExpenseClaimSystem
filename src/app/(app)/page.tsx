'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { DemoBar } from '@/components/DemoBar';
import { PeriodSelect, SummaryCard, periodLabel, useDash } from '@/components/HomeData';
import { periodQuery, usePeriod } from '@/components/PeriodPicker';
import { Icon, Loading, useApp } from '@/components/ui';
import { fmtDate } from '@/lib/client';

/* Home: three summary cards only. Charts and status breakdowns live on their detail pages (/summary/…). */
function Home() {
  const { user, money, can } = useApp();
  const [period, setPeriod] = usePeriod('this_year');
  const { data, error, reload } = useDash(period);
  const approver = can('claim.approve') || can('claim.approve_final') || can('claim.approve_any');
  const q = periodQuery(period);
  const label = periodLabel(period, fmtDate);

  return (
    <div className="page stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h1>Hello, {user.name.split(' ')[0]}</h1>
          <div className="muted small">{data?.scope === 'company' ? 'Company-wide summary' : 'Your expense claims and advances'}</div>
        </div>
        <div className="row">
          {can('advance.request') && <Link href="/advances/new" className="btn hide-sm"><Icon name="wallet" /> Request advance</Link>}
          {can('claim.create') && <Link href="/claims/new" className="btn primary hide-sm"><Icon name="plus" /> New claim</Link>}
        </div>
      </div>
      <PeriodSelect value={period} onChange={setPeriod} />
      <DemoBar />
      {error ? (
        <div className="alert error row between wrap">Could not load the summary: {error}<button className="btn sm" onClick={reload}>Try again</button></div>
      ) : !data ? <Loading /> : (
        <div className="summary-cards">
          <SummaryCard href={`/summary/spending?${q}`} icon="chart" title="Spending Summary" value={money(data.total)}
            sub={<>{label} · approved and paid{data.pending ? ` · ${money(data.pending)} pending` : ''}</>} />
          <SummaryCard href={`/summary/claims?${q}`} icon="inbox" title="Claim Approvals & Payments" badge={approver ? data.toApprove.count : undefined}
            value={approver ? `${data.toApprove.count} to approve` : `${data.status.submitted?.count ?? 0} waiting`}
            sub={approver ? `${money(data.toApprove.total)} waiting for you` : `${money(data.status.submitted?.total ?? 0)} waiting for approval`} />
          <SummaryCard href={`/summary/advances?${q}`} icon="wallet" title="Cash Advances" value={money(data.advances.outstanding.total)}
            sub={`${data.advances.outstanding.count} outstanding${data.advances.overdue ? ` · ${data.advances.overdue} over 30 days` : ''}`} />
        </div>
      )}
    </div>
  );
}

export default function HomePage() { return <Suspense fallback={<Loading />}><Home /></Suspense>; }
