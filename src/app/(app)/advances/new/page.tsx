'use client';
import Link from 'next/link';
import { AdvanceForm } from '@/components/AdvanceForm';
import { Icon } from '@/components/ui';
import { BackButton } from '@/components/BackButton';

export default function NewAdvance() {
  return (
    <div className="page">
      <div className="page-head"><div className="row"><BackButton fallback="/advances" /><h1>Request a cash advance</h1></div></div>
      <AdvanceForm />
    </div>
  );
}
