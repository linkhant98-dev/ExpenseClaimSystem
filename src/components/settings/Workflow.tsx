'use client';
import { useEffect, useState } from 'react';
import { Icon, Loading, Modal, useApp, useLoad } from '../ui';
import { api } from '@/lib/client';
import type { RoleDef } from '@/lib/perms';

interface Rule { id: string; minAmount: number; kind: 'team' | 'role' | 'user'; roleKey: string | null; userId: string | null; label: string; who: string }
interface Approver { id: string; name: string; roleName: string }

/** Settings → Approval workflow: extra approval levels by amount. */
export function Workflow() {
  const { money, settings } = useApp();
  const { data, setData } = useLoad(() => api<{ rules: Rule[] }>('approval-rules'), []);
  const [edit, setEdit] = useState<Rule | 'new' | null>(null);
  const [example, setExample] = useState('750000');
  if (!data) return <Loading />;
  const amount = Number(example) || 0;
  const route = ['Claimant’s approver (or the approval team)', ...data.rules.filter((r) => amount >= r.minAmount).map((r) => r.label || r.who)];

  return (
    <div className="stack">
      <div className="card">
        <div className="card-head"><h2>Approval levels</h2><button className="btn primary sm" onClick={() => setEdit('new')}><Icon name="plus" /> Add level</button></div>
        <div className="list-item">
          <div className="step-num">1</div>
          <div className="grow"><b>Every claim</b><div className="small muted">The approver picked on the claim, or the person’s default approver. If none is set, the <b>approval team</b> (everyone whose role has “Team approvals &amp; final approval”).</div></div>
        </div>
        {data.rules.map((r, i) => (
          <div key={r.id} className="list-item click" style={{ cursor: 'pointer' }} onClick={() => setEdit(r)}>
            <div className="step-num">{i + 2}</div>
            <div className="grow">
              <b>Claims from {money(r.minAmount)}</b>
              <div className="small muted">also need approval by <b>{r.who}</b>{r.kind === 'role' ? ' (anyone with this role)' : ''}{r.label ? ` · shown as “${r.label}”` : ''}</div>
            </div>
            <Icon name="more" size={18} />
          </div>
        ))}
        {data.rules.length === 0 && <div className="card-pad small muted">No extra levels: one approval is enough for every claim. Add a level to send larger claims to finance, a director or a role.</div>}
      </div>

      <div className="card card-pad stack-sm">
        <h2>Try it</h2>
        <div className="row wrap"><span className="small">A claim of</span><input className="input num" style={{ maxWidth: 160 }} inputMode="decimal" value={example} onChange={(e) => setExample(e.target.value.replace(/[^\d.]/g, ''))} /><span className="small">{settings.currency} goes to:</span></div>
        <div className="route">{route.map((x, i) => <span key={i} className="route-step"><span className="step-num sm">{i + 1}</span>{x}</span>)}</div>
        <div className="tiny muted">Levels are fixed when a claim is submitted, so changing them here does not move claims already waiting. A level for the claimant themself goes to the approval team instead.</div>
      </div>

      {edit && <RuleDialog rule={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={(rules) => { setData({ rules }); setEdit(null); }} />}
    </div>
  );
}

function RuleDialog({ rule, onClose, onSaved }: { rule: Rule | null; onClose: () => void; onSaved: (r: Rule[]) => void }) {
  const { toast, settings } = useApp();
  const [f, setF] = useState({ minAmount: String(rule?.minAmount ?? ''), kind: rule?.kind ?? 'team', roleKey: rule?.roleKey ?? '', userId: rule?.userId ?? '', label: rule?.label ?? '' });
  const [roles, setRoles] = useState<RoleDef[]>([]);
  const [people, setPeople] = useState<Approver[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ roles: RoleDef[] }>('roles').then((r) => setRoles(r.roles)).catch(() => {});
    api<{ approvers: Approver[] }>('users').then((r) => setPeople(r.approvers)).catch(() => {});
  }, []);
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const body = { minAmount: Number(f.minAmount) || 0, kind: f.kind, roleKey: f.kind === 'role' ? f.roleKey : null, userId: f.kind === 'user' ? f.userId : null, label: f.label };
      const r = await api<{ rules: Rule[] }>(rule ? `approval-rules/${rule.id}` : 'approval-rules', { method: rule ? 'PUT' : 'POST', body });
      toast('Approval level saved'); onSaved(r.rules);
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  const del = async () => {
    if (!rule || !confirm('Remove this approval level?')) return;
    const r = await api<{ rules: Rule[] }>(`approval-rules/${rule.id}`, { method: 'DELETE' }); toast('Removed'); onSaved(r.rules);
  };
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  return (
    <Modal title={rule ? 'Edit approval level' : 'Add approval level'} onClose={onClose} footer={<>
      {rule && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={del}><Icon name="trash" /> Remove</button>}
      <button className="btn" onClick={onClose}>Close</button>
      <button className="btn primary" onClick={save} disabled={busy || (f.kind === 'role' && !f.roleKey) || (f.kind === 'user' && !f.userId)}>{busy ? 'Saving…' : 'Save'}</button>
    </>}>
      <div className="stack">
        {err && <div className="alert error">{err}</div>}
        <label className="field">Claims from this amount ({settings.currency})<input className="input num" inputMode="decimal" value={f.minAmount} onChange={(e) => set({ minAmount: e.target.value.replace(/[^\d.]/g, '') })} placeholder="500000" autoFocus /></label>
        <div className="field">Need approval by
          <div className="seg" style={{ marginTop: 4 }}>
            {([['team', 'Approval team'], ['role', 'A role'], ['user', 'One person']] as const).map(([k, l]) => <button key={k} type="button" className={f.kind === k ? 'on' : ''} onClick={() => set({ kind: k })}>{l}</button>)}
          </div>
        </div>
        {f.kind === 'team' && <div className="small muted">Anyone whose role has “Team approvals &amp; final approval” (Finance and Admin by default).</div>}
        {f.kind === 'role' && <label className="field">Role<select className="input" value={f.roleKey} onChange={(e) => set({ roleKey: e.target.value })}><option value="">Choose…</option>{roles.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</select></label>}
        {f.kind === 'user' && <label className="field">Person<select className="input" value={f.userId} onChange={(e) => set({ userId: e.target.value })}><option value="">Choose…</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.roleName})</option>)}</select></label>}
        <label className="field">Name of this level (optional)<input className="input" value={f.label} maxLength={60} onChange={(e) => set({ label: e.target.value })} placeholder="e.g. Finance check, Director approval" /></label>
      </div>
    </Modal>
  );
}
