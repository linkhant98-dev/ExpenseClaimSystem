'use client';
import { Suspense } from 'react';
import { ClaimList } from '@/components/ClaimList';
import { useApp } from '@/components/ui';

export default function Advances() {
  const { can } = useApp();
  const all = can('claim.view_all') || can('claim.pay') || can('claim.approve_any');
  return (
    <Suspense>
      <ClaimList scope={all ? 'all' : 'mine'} kind="advance" title="Cash advances"
        subtitle={all ? 'Request money up front, then settle it with an expense claim' : 'Your cash advances. Settle each one with an expense claim after spending.'} />
    </Suspense>
  );
}
