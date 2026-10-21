'use client';
import Link from 'next/link';
import { ClaimForm } from '@/components/ClaimForm';
import { Icon } from '@/components/ui';

export default function NewClaim() {
  return (
    <div className="page">
      <div className="page-head">
        <div className="row"><Link href="/claims" className="btn ghost icon" aria-label="Back"><Icon name="arrowLeft" /></Link><h1>New expense claim</h1></div>
      </div>
      <ClaimForm />
    </div>
  );
}
