import { Suspense } from 'react';
import { ClaimList } from '@/components/ClaimList';

export default function AllClaims() {
  return <Suspense><ClaimList scope="all" kind="claim" title="All claims" subtitle="Everyone's expense claims" /></Suspense>;
}
