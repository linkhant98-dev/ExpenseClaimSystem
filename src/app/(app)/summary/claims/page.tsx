'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { BackButton } from '@/components/BackButton';
import { StatusCard, useDash } from '@/components/HomeData';
import { usePeriod } from '@/components/PeriodPicker';
import { Empty, Loading, StatusBadge, useApp } from '@/components/ui';
import { fmtDate } from '@/lib/client';

function Claims() {
  const { money, can } = useApp();
  const [period] = usePeriod('this_year');
  const { data, error, reload } = useDash(period);
  const approver = can('claim.approve') || can('claim.approve_final') || can('claim.approve_any');
  const company = data?.scope === 'company';
  const list = can('claim.view_all') ? '/claims/all' : '/claims';
  return (
    <div className="page stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div className="page-title"><BackButton fallback="/" /><h1>Claim Approvals &amp; Payments</h1><div className="muted small">{company ? 'All expense claims, as of now' : 'Your expense claims, as of now'}</div></div>
      </div>
      {error ? <div className="alert error row between wrap">Could not load claims: {error}<button className="btn sm" onClick={reload}>Try again</button></div> : !data ? <Loading /> : (
        <>
          <div className="status-cards">
            <StatusCard label="Waiting for approval" noun="claim" count={data.status.submitted?.count ?? 0} total={data.status.submitted?.total ?? 0} money={money} href={`${list}?status=submitted`} />
            {approver && <StatusCard label="For you to approve" noun="claim" count={data.toApprove.count} total={data.toApprove.total} money={money} href="/approvals"
              note={data.toApproveAll.count > data.toApprove.count ? `+ ${data.toApproveAll.count - data.toApprove.count} more you can approve as an override` : undefined} />}
            <StatusCard label={can('claim.pay') ? 'Approved for payment' : 'Approved, waiting for payment'} noun="claim" count={data.status.approved?.count ?? 0} total={data.status.approved?.total ?? 0} money={money}
              href={can('claim.pay') ? '/claims/all?status=approved' : '/claims?status=approved'} />
          </div>
          <div className="card">
            <div className="card-head"><h2>Recent claims</h2><Link href={list} className="small">See all</Link></div>
            {data.recent.length === 0 ? <Empty>No claims yet. <Link href="/claims/new">Create your first claim</Link>.</Empty> : data.recent.map((c) => (
              <Link key={c.id} href={`/claims/${c.id}`} className="list-item">
                <div className="grow">
                  <div className="ellipsis" style={{ fontWeight: 600 }}>{c.title}</div>
                  <div className="tiny muted ellipsis">{c.claimNo}{company ? ` · ${c.userName}` : ''} · {fmtDate(c.submittedAt || c.createdAt)}</div>
                </div>
                <div className="right"><div className="num" style={{ fontWeight: 650 }}>{money(c.total)}</div><StatusBadge status={c.status} kind={c.kind} /></div>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
export default function ClaimsSummaryPage() { return <Suspense fallback={<Loading />}><Claims /></Suspense>; }
