import { Suspense } from 'react';
import { ClaimList } from '@/components/ClaimList';

export default function MyClaims() {
  return <Suspense><ClaimList scope="mine" title="My claims" subtitle="Claims you created" /></Suspense>;
}
