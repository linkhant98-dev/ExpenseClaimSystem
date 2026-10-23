'use client';
import Link from 'next/link';
import { AdvanceForm } from '@/components/AdvanceForm';
import { Icon } from '@/components/ui';

export default function NewAdvance() {
  return (
    <div className="page">
      <div className="page-head"><div className="row"><Link href="/advances" className="btn ghost icon" aria-label="Back"><Icon name="arrowLeft" /></Link><h1>Request a cash advance</h1></div></div>
      <AdvanceForm />
    </div>
  );
}
