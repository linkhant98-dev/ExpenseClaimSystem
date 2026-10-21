import { Suspense } from 'react';
import { ClaimList } from '@/components/ClaimList';

export default function AllClaims() {
  return <Suspense><ClaimList scope="all" title="All claims" subtitle="Everyone's claims" /></Suspense>;
}
