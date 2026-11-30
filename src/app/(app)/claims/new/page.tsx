'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { ClaimForm } from '@/components/ClaimForm';
import { Icon } from '@/components/ui';
import { BackButton } from '@/components/BackButton';

function NewClaimInner() {
  // /claims/new?advance=<id> starts a claim that settles that cash advance.
  const advance = useSearchParams().get('advance') ?? undefined;
  return (
    <div className="page">
      <div className="page-head">
        <div className="row"><BackButton fallback={advance ? `/claims/${advance}` : '/claims'} /><h1>{advance ? 'Settle cash advance' : 'New expense claim'}</h1></div>
      </div>
      <ClaimForm settleAdvance={advance} />
    </div>
  );
}

export default function NewClaim() {
  return <Suspense><NewClaimInner /></Suspense>;
}
