'use client';
import Link from 'next/link';
import { useState } from 'react';
import { FundDialog } from '@/components/FundDialog';
import { Empty, Icon, Kpi, Loading, useApp, useLoad } from '@/components/ui';
import { api } from '@/lib/client';
import type { Fund } from '@/lib/types';
import { BackButton } from '@/components/BackButton';

export default function PettyCash() {
  const { money, can } = useApp();
  const mgr = can('petty.manage');
  const { data, error, reload } = useLoad(() => api<{ funds: Fund[] }>('funds'), []);
  const [creating, setCreating] = useState(false);
  const funds = data?.funds ?? [];
  const active = funds.filter((f) => f.active);
  return (
    <div className="page stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div className="page-title"><BackButton fallback="/more" mobileOnly /><h1>Petty cash</h1><div className="muted small">Cash funds that pay approved expense claims</div></div>
        {mgr && <button className="btn primary" onClick={() => setCreating(true)}><Icon name="plus" /> New fund</button>}
      </div>
      {error && <div className="alert error">{error}</div>}
      {!data ? <Loading /> : (
        <>
          <div className="grid kpis">
            <Kpi label="Cash on hand" value={money(active.reduce((s, f) => s + f.balance, 0))} sub={`${active.length} active fund(s)`} />
            <Kpi label="Paid out this month" value={money(active.reduce((s, f) => s + f.paidOutMonth, 0))} />
            <Kpi label="To top up to float" value={money(active.reduce((s, f) => s + Math.max(0, f.floatAmount - f.balance), 0))} />
            <Kpi label="Low balance" value={active.filter((f) => f.lowThreshold > 0 && f.balance <= f.lowThreshold).length} sub="fund(s) need cash" />
          </div>
          <div className="card">
            {funds.length === 0 ? <Empty icon="wallet">No petty cash funds yet.{mgr && <> <button className="btn sm" onClick={() => setCreating(true)} style={{ marginLeft: 6 }}>Create one</button></>}</Empty> : funds.map((f) => {
              const low = f.lowThreshold > 0 && f.balance <= f.lowThreshold;
              return (
                <Link key={f.id} href={`/petty-cash/${f.id}`} className="list-item" style={{ opacity: f.active ? 1 : .55 }}>
                  <div className="avatar"><Icon name="wallet" size={18} /></div>
                  <div className="grow">
                    <div className="row" style={{ gap: 8 }}><b>{f.name}</b>{!f.active && <span className="badge t-gray">Closed</span>}{low && <span className="badge t-red">Low</span>}</div>
                    <div className="tiny muted">Custodian {f.custodianName || '—'} · Float {money(f.floatAmount)}</div>
                    {f.floatAmount > 0 && <div className={`meter${low ? ' over' : ''}`} style={{ marginTop: 6, maxWidth: 320 }}><div style={{ width: `${Math.min(100, (f.balance / f.floatAmount) * 100)}%` }} /></div>}
                  </div>
                  <div className="right"><div className="num" style={{ fontWeight: 750, fontSize: 17 }}>{money(f.balance)}</div><div className="tiny muted">balance</div></div>
                </Link>
              );
            })}
          </div>
        </>
      )}
      {creating && <FundDialog onClose={() => setCreating(false)} onSaved={() => { setCreating(false); reload(); }} />}
    </div>
  );
}
