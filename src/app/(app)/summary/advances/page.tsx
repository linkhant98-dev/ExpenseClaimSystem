'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { BackButton } from '@/components/BackButton';
import { StatusCard, useDash } from '@/components/HomeData';
import { PeriodPicker, usePeriod } from '@/components/PeriodPicker';
import { Icon, Loading, useApp } from '@/components/ui';

function Advances() {
  const { money, can } = useApp();
  const [period, setPeriod] = usePeriod('this_year');
  const { data, error, reload } = useDash(period);
  const a = data?.advances;
  return (
    <div className="page stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div className="page-title"><BackButton fallback="/" /><h1>Cash Advances</h1><div className="muted small">{data?.scope === 'company' ? 'All cash advances' : 'Your cash advances'}</div></div>
        {can('advance.request') && <Link href="/advances/new" className="btn primary hide-sm"><Icon name="plus" /> Request advance</Link>}
      </div>
      <div className="card card-pad"><PeriodPicker value={period} onChange={setPeriod} /><div className="tiny muted" style={{ marginTop: 6 }}>The period applies to Disbursed and Settled. Outstanding and Waiting are as of now.</div></div>
      {error ? <div className="alert error row between wrap">Could not load advances: {error}<button className="btn sm" onClick={reload}>Try again</button></div> : !a ? <Loading /> : (
        <div className="status-cards">
          <StatusCard label="Outstanding" noun="advance" count={a.outstanding.count} total={a.outstanding.total} money={money} href="/advances?status=paid" note={a.overdue ? `${a.overdue} over 30 days` : 'Disbursed, not settled yet'} />
          <StatusCard label="Waiting for approval or payment" noun="advance" count={a.pending.count} total={a.pending.total} money={money} href="/advances?status=submitted" />
          <StatusCard label="Disbursed in period" noun="advance" count={a.issued.count} total={a.issued.total} money={money} href="/advances" />
          <StatusCard label="Settled in period" noun="advance" count={a.settled.count} total={a.settled.total} money={money} href="/advances?status=settled" />
        </div>
      )}
    </div>
  );
}
export default function AdvancesSummaryPage() { return <Suspense fallback={<Loading />}><Advances /></Suspense>; }
