'use client';
import { DemoData } from '@/components/settings/DemoData';
import { useApp } from '@/components/ui';
import { BackButton } from '@/components/BackButton';

/** Demo data screen (admins): load, reset or remove sample data; same as Settings → Demo data. */
export default function DemoPage() {
  const { user } = useApp();
  return (
    <div className="page stack">
      <div className="page-head" style={{ marginBottom: 0 }}><div className="page-title"><BackButton fallback="/more" mobileOnly /><h1>Demo data</h1><div className="muted small">Sample company data to try the system. Real records are never touched.</div></div></div>
      {user.role === 'admin' ? <DemoData /> : <div className="alert warn">Only an admin can manage demo data.</div>}
    </div>
  );
}
