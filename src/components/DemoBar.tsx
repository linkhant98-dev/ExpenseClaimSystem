'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Icon, useApp } from './ui';
import { api } from '@/lib/client';
import { ConfirmDemo, type DemoStatus } from './settings/DemoData';

/** Admin-only strip on the Dashboard and Reports: what demo data is loaded, with Load / Reset / Remove right here. */
export function DemoBar() {
  const { user, toast } = useApp();
  const [st, setSt] = useState<DemoStatus | null>(null);
  const [ask, setAsk] = useState<'' | 'reset' | 'remove'>('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (user.role === 'admin') api<DemoStatus>('demo').then(setSt).catch(() => {}); }, [user.role]);
  if (user.role !== 'admin' || !st) return null;
  const run = async (action: 'load' | 'reset' | 'remove', confirm = '') => {
    setBusy(true);
    try { await api('demo', { body: { action, confirm } }); toast(action === 'remove' ? 'Demo data removed' : 'Demo data ready'); setTimeout(() => window.location.reload(), 600); }
    catch (e) { toast((e as Error).message); setBusy(false); }
  };
  return (
    <div className="demo-bar">
      <span className="badge t-amber">Demo</span>
      <span className="grow small">
        {st.loaded
          ? <>Showing demo data: <b>{st.claims}</b> claims, <b>{st.advances}</b> cash advances, <b>{st.people}</b> people (password <code>{st.password}</code>).</>
          : <>No demo data. Load a year of sample claims, cash advances and petty cash to try every screen.</>}
      </span>
      <span className="row wrap" style={{ gap: 6 }}>
        {!st.loaded && <button className="btn primary sm" disabled={busy} onClick={() => run('load')}>{busy ? 'Loading…' : 'Load demo data'}</button>}
        {st.loaded && <button className="btn sm" disabled={busy} onClick={() => setAsk('reset')}>Reset</button>}
        {st.loaded && <button className="btn sm danger" disabled={busy} onClick={() => setAsk('remove')}>Remove</button>}
        <Link href="/demo" className="btn sm ghost">More <Icon name="arrowLeft" size={14} /></Link>
      </span>
      {ask && <ConfirmDemo action={ask} busy={busy} onClose={() => setAsk('')} onConfirm={(c) => run(ask, c)} />}
    </div>
  );
}
