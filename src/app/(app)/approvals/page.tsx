'use client';
import { Suspense, useState } from 'react';
import { ClaimList } from '@/components/ClaimList';

/** Approvals: what is waiting for you, and your own claims and advances waiting for others (and for whom). */
export default function Approvals() {
  const [tab, setTab] = useState<'approvals' | 'waiting'>('approvals');
  const tabs = (
    <div className="seg" role="tablist">
      <button role="tab" aria-selected={tab === 'approvals'} className={tab === 'approvals' ? 'on' : ''} onClick={() => setTab('approvals')}>Waiting for me</button>
      <button role="tab" aria-selected={tab === 'waiting'} className={tab === 'waiting' ? 'on' : ''} onClick={() => setTab('waiting')}>My requests waiting</button>
    </div>
  );
  return (
    <Suspense>
      {tab === 'approvals'
        ? <ClaimList key="a" scope="approvals" title="Approvals" subtitle="Claims and cash advances waiting for your decision" head={tabs} />
        : <ClaimList key="w" scope="waiting" title="Approvals" subtitle="Your own claims and cash advances, and who they are waiting for (nobody approves their own request)" head={tabs} />}
    </Suspense>
  );
}
