import { Suspense } from 'react';
import { ClaimList } from '@/components/ClaimList';

export default function Approvals() {
  return <Suspense><ClaimList scope="approvals" title="Approvals" subtitle="Claims waiting for your decision" /></Suspense>;
}
