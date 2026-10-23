'use client';
import { useState } from 'react';
import { Icon, Loading, Modal, useApp, useLoad } from '../ui';
import { api } from '@/lib/client';

export interface DemoStatus { loaded: boolean; people: number; claims: number; advances: number; funds: number; realClaims: number; realPeople: number; password: string }

const LOGINS = [
  ['khin', 'Director', 'Approves claims from 2,000,000'], ['thandar', 'Finance', 'Finance check, payments, reports'], ['nilar', 'Cashier', 'Pays claims, HQ petty cash'],
  ['kyaw', 'Approver', 'Sales manager'], ['hla', 'Approver', 'Operations manager, Mandalay cash'], ['su', 'Approver', 'IT manager'],
  ['aye', 'Employee', 'Sales'], ['zaw', 'Employee', 'Operations'], ['ei', 'Employee', 'IT'], ['may', 'Employee', 'Marketing'],
];

/** Settings → Demo data: load, reset or remove a year of sample data. Real records are never touched. */
export function DemoData() {
  const { user, toast } = useApp();
  const { data, setData } = useLoad(() => api<DemoStatus>('demo'), []);
  const [ask, setAsk] = useState<'' | 'reset' | 'remove'>('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  if (!data) return <Loading />;
  const admin = user.role === 'admin';
  const run = async (action: 'load' | 'reset' | 'remove', confirm = '') => {
    setBusy(action); setErr('');
    try {
      setData(await api<DemoStatus>('demo', { body: { action, confirm } })); setAsk('');
      toast(action === 'remove' ? 'Demo data removed' : 'Demo data ready — reloading');
      if (action !== 'remove') setTimeout(() => window.location.reload(), 900);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  };
  return (
    <div className="stack">
      {err && <div className="alert error">{err}</div>}
      <div className="card card-pad stack">
        <div>
          <div className="eyebrow">Try the system</div>
          <h2 style={{ marginTop: 6 }}>Demo data</h2>
          <div className="muted small" style={{ marginTop: 4 }}>
            A year of realistic sample data: 14 people in 7 departments, Director and Cashier roles, a 3-level approval workflow,
            two petty cash funds, about 200 claims in every status with PDF receipts, category budgets and extra payment methods.
            Everything is marked as demo, so <b>Reset</b> and <b>Remove</b> only touch demo records. No alerts are sent.
          </div>
        </div>
        <div className="grid kpis">
          <div className="card kpi"><div className="label">Status</div><div className="value" style={{ fontSize: 18 }}>{data.loaded ? <span className="badge t-green">Loaded</span> : <span className="badge t-gray">Not loaded</span>}</div></div>
          <div className="card kpi"><div className="label">Demo people</div><div className="value">{data.people}</div></div>
          <div className="card kpi"><div className="label">Demo claims</div><div className="value">{data.claims}</div><div className="sub">+ {data.advances} cash advances</div></div>
          <div className="card kpi"><div className="label">Your real data</div><div className="value">{data.realClaims}</div><div className="sub">claims · {data.realPeople} people (kept)</div></div>
        </div>
        {!admin && <div className="alert warn small">Only an admin can load or reset demo data.</div>}
        <div className="row wrap">
          {!data.loaded && <button className="btn primary" disabled={!admin || !!busy} onClick={() => run('load')}><Icon name="plus" /> {busy === 'load' ? 'Loading… (a few seconds)' : 'Load demo data'}</button>}
          {data.loaded && <button className="btn primary" disabled={!admin || !!busy} onClick={() => setAsk('reset')}>Reset demo data</button>}
          {data.loaded && <button className="btn danger" disabled={!admin || !!busy} onClick={() => setAsk('remove')}><Icon name="trash" /> Remove demo data</button>}
        </div>
        <div className="tiny muted">Before going live, remove the demo data so reports only show real claims.</div>
      </div>

      {data.loaded && (
        <div className="card">
          <div className="card-head"><h2>Demo sign-ins</h2><span className="tiny muted">password <code>{data.password}</code> for everyone</span></div>
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Username</th><th>Role</th><th className="hide-sm">What to try</th></tr></thead>
            <tbody>{LOGINS.map(([u, r, w]) => <tr key={u}><td className="num" style={{ fontWeight: 600 }}>{u}</td><td><span className="badge t-blue">{r}</span></td><td className="small hide-sm">{w}</td></tr>)}</tbody>
          </table></div>
          <div className="card-pad tiny muted">If one of these usernames was already used by a real person, the demo one ends in <code>.demo</code> (e.g. <code>kyaw.demo</code>).</div>
        </div>
      )}

      {ask && <ConfirmDemo action={ask} busy={!!busy} onClose={() => setAsk('')} onConfirm={(c) => run(ask, c)} />}
    </div>
  );
}

export function ConfirmDemo({ action, busy, onClose, onConfirm }: { action: 'reset' | 'remove'; busy: boolean; onClose: () => void; onConfirm: (c: string) => void }) {
  const [text, setText] = useState('');
  const word = action.toUpperCase();
  return (
    <Modal title={action === 'reset' ? 'Reset demo data' : 'Remove demo data'} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className={`btn ${action === 'remove' ? 'danger solid' : 'primary'}`} disabled={busy || text !== word} onClick={() => onConfirm(text)}>{busy ? 'Working…' : action === 'reset' ? 'Reset' : 'Remove'}</button>
    </>}>
      <div className="stack">
        <div className="alert warn small">{action === 'reset'
          ? 'All demo people, claims, receipts and petty cash are deleted and created again fresh. Changes you made to demo records are lost. Real records are not touched.'
          : 'All demo people, claims, receipts, petty cash funds, roles and workflow levels are deleted. Real records are not touched.'}</div>
        <label className="field">Type {word} to confirm<input className="input" value={text} onChange={(e) => setText(e.target.value.toUpperCase())} autoFocus /></label>
      </div>
    </Modal>
  );
}
