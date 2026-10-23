import { Suspense } from 'react';
import { ClaimList } from '@/components/ClaimList';

export default function MyClaims() {
  return <Suspense><ClaimList scope="mine" kind="claim" title="My claims" subtitle="Expense claims you created" /></Suspense>;
}
