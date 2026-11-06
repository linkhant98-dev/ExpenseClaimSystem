'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon, Loading, Modal, useApp, useLoad } from '../ui';
import { api } from '@/lib/client';
import type { RoleDef } from '@/lib/perms';

interface Rule { id: string; minAmount: number; kind: 'team' | 'role' | 'user'; roleKey: string | null; userId: string | null; label: string; who: string; appliesTo: 'all' | 'claim' | 'advance' }
interface Approver { id: string; name: string; roleName: string }
type Flow = 'claim' | 'advance';
const FLOW: Record<Flow, { title: string; noun: string; one: string; after: string }> = {
  claim: { title: 'Expense claims', noun: 'Claims', one: 'claim', after: 'Then finance pays it.' },
  advance: { title: 'Cash advances', noun: 'Advances', one: 'advance', after: 'Then the cashier disburses it. The expense claim that settles the advance follows the same route.' },
};

/** Settings → Approval workflow: the approval route for expense claims and for cash advances, with extra levels by amount. */
export function Workflow() {
  const { settings } = useApp();
  const { data, setData } = useLoad(() => api<{ rules: Rule[] }>('approval-rules'), []);
  const [edit, setEdit] = useState<{ rule: Rule | null; flow: Flow } | null>(null);
  const [example, setExample] = useState('750000');
  if (!data) return <Loading />;
  const amount = Number(example) || 0;
  const rulesFor = (f: Flow) => data.rules.filter((r) => r.appliesTo === 'all' || r.appliesTo === f);

  return (
    <div className="stack">
      <div className="grid two" style={{ alignItems: 'start' }}>
        {(['claim', 'advance'] as Flow[]).map((f) => <Route key={f} flow={f} rules={rulesFor(f)} onEdit={(rule) => setEdit({ rule, flow: f })} />)}
      </div>

      <SelfApproval />

      <div className="card card-pad stack-sm">
        <h2>Try it</h2>
        <div className="row wrap"><span className="small">An amount of</span><input className="input num" style={{ maxWidth: 160 }} inputMode="decimal" value={example} onChange={(e) => setExample(e.target.value.replace(/[^\d.]/g, ''))} /><span className="small">{settings.currency} goes to:</span></div>
        {(['claim', 'advance'] as Flow[]).map((f) => (
          <div key={f} className="stack-sm" style={{ gap: 4 }}>
            <div className="tiny muted" style={{ fontWeight: 650, textTransform: 'uppercase' }}>{FLOW[f].title}</div>
            <div className="route">{[f === 'advance' ? 'Manager (the requester’s approver)' : 'Claimant’s approver (or the approval team)', ...rulesFor(f).filter((r) => amount >= r.minAmount).map((r) => r.label || r.who), f === 'advance' ? 'Cashier disburses' : 'Paid'].map((x, i, all) =>
              <span key={i} className="route-step">{i < all.length - 1 && <span className="step-num sm">{i + 1}</span>}{x}</span>)}</div>
          </div>
        ))}
        <div className="tiny muted">Levels are fixed when a claim or advance is submitted, so changing them here does not move requests already waiting. A level for the requester themself goes to the approval team instead. If nobody else can approve a level, the request cannot be submitted (the requester is told why).</div>
      </div>

      {edit && <RuleDialog rule={edit.rule} flow={edit.flow} onClose={() => setEdit(null)} onSaved={(rules) => { setData({ rules }); setEdit(null); }} />}
    </div>
  );
}

/** May people approve their own requests? Two separate choices; both are recorded in the request's history. */
function SelfApproval() {
  const { settings, toast } = useApp();
  const router = useRouter();
  const [v, setV] = useState({ selfApproveWhenAlone: settings.selfApproveWhenAlone !== false, adminApproveOwn: settings.adminApproveOwn !== false });
  const save = async (p: Partial<typeof v>) => {
    const before = v;
    setV({ ...v, ...p });
    try { await api('settings', { method: 'PUT', body: p }); toast('Saved'); router.refresh(); }
    catch (e) { setV(before); toast((e as Error).message); }
  };
  const row = (checked: boolean, on: (x: boolean) => void, title: string, hint: string) => (
    <label className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
      <input type="checkbox" checked={checked} onChange={(e) => on(e.target.checked)} style={{ width: 18, height: 18, marginTop: 2 }} />
      <span><b>{title}</b><span className="small muted" style={{ display: 'block' }}>{hint}</span></span>
    </label>
  );
  return (
    <div className="card card-pad stack-sm">
      <h2>Approving your own request</h2>
      {row(v.adminApproveOwn, (x) => save({ adminApproveOwn: x }), 'Admins can approve their own requests', 'Anyone whose role has “Approve any claim (override)”. Turn this off once other people do the approving, so that nobody approves their own spending.')}
      {row(v.selfApproveWhenAlone, (x) => save({ selfApproveWhenAlone: x }), 'Anyone can approve their own request when no one else can', 'Only the level nobody else can approve. When this is off, such a request is refused at submit, with the reason.')}
      <div className="tiny muted">Either way, the request’s history says “own request”, and Insights lists these under “Worth a second look”.</div>
    </div>
  );
}

function Route({ flow, rules, onEdit }: { flow: Flow; rules: Rule[]; onEdit: (r: Rule | null) => void }) {
  const { money } = useApp();
  const t = FLOW[flow];
  return (
    <div className="card">
      <div className="card-head"><h2>{t.title}</h2><button className="btn primary sm" onClick={() => onEdit(null)}><Icon name="plus" /> Add level</button></div>
      <div className="list-item">
        <div className="step-num">1</div>
        <div className="grow"><b>Every {t.one}: {flow === 'advance' ? 'Manager' : 'Approver'}</b><div className="small muted">The approver picked on the {t.one}, or the person’s default approver (their manager). If none is set, the <b>approval team</b> (everyone whose role has “Team approvals &amp; final approval”).</div></div>
      </div>
      {rules.map((r, i) => (
        <div key={r.id} className="list-item click" style={{ cursor: 'pointer' }} onClick={() => onEdit(r)}>
          <div className="step-num">{i + 2}</div>
          <div className="grow">
            <b>{r.label || r.who}</b>{r.appliesTo === 'all' && <span className="badge t-gray" style={{ marginLeft: 6 }}>claims and advances</span>}
            <div className="small muted">{r.minAmount > 0 ? `${t.noun} from ${money(r.minAmount)}` : `Every ${t.one}`} · approved by <b>{r.who}</b>{r.kind === 'role' ? ' (anyone with this role)' : ''}</div>
          </div>
          <Icon name="more" size={18} />
        </div>
      ))}
      <div className="card-pad small muted">{rules.length === 0 ? `No extra levels: one approval is enough for every ${t.one}. ` : ''}{t.after}</div>
    </div>
  );
}

function RuleDialog({ rule, flow, onClose, onSaved }: { rule: Rule | null; flow: Flow; onClose: () => void; onSaved: (r: Rule[]) => void }) {
  const { toast, settings } = useApp();
  const [f, setF] = useState({ minAmount: String(rule?.minAmount ?? ''), kind: rule?.kind ?? 'team', roleKey: rule?.roleKey ?? '', userId: rule?.userId ?? '', label: rule?.label ?? '', appliesTo: rule?.appliesTo ?? flow });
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
      const body = { minAmount: Number(f.minAmount) || 0, kind: f.kind, roleKey: f.kind === 'role' ? f.roleKey : null, userId: f.kind === 'user' ? f.userId : null, label: f.label, appliesTo: f.appliesTo };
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
        <label className="field">Applies to
          <select className="input" value={f.appliesTo} onChange={(e) => set({ appliesTo: e.target.value as Rule['appliesTo'] })}>
            <option value="claim">Expense claims</option><option value="advance">Cash advances (and their settlement claims)</option><option value="all">Both</option>
          </select>
        </label>
        <label className="field">From this amount ({settings.currency}; 0 = every one)<input className="input num" inputMode="decimal" value={f.minAmount} onChange={(e) => set({ minAmount: e.target.value.replace(/[^\d.]/g, '') })} placeholder="500000" autoFocus /></label>
        <div className="field">Need approval by
          <div className="seg" style={{ marginTop: 4 }}>
            {([['team', 'Approval team'], ['role', 'A role'], ['user', 'One person']] as const).map(([k, l]) => <button key={k} type="button" className={f.kind === k ? 'on' : ''} onClick={() => set({ kind: k })}>{l}</button>)}
          </div>
        </div>
        {f.kind === 'team' && <div className="small muted">Anyone whose role has “Team approvals &amp; final approval” (Finance and Admin by default).</div>}
        {f.kind === 'role' && <label className="field">Role<select className="input" value={f.roleKey} onChange={(e) => set({ roleKey: e.target.value })}><option value="">Choose…</option>{roles.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</select></label>}
        {f.kind === 'user' && <label className="field">Person<select className="input" value={f.userId} onChange={(e) => set({ userId: e.target.value })}><option value="">Choose…</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.roleName})</option>)}</select></label>}
        <label className="field">Name of this level (optional)<input className="input" value={f.label} maxLength={60} onChange={(e) => set({ label: e.target.value })} placeholder="e.g. Director approval, Chief Accountant (CA)" /></label>
      </div>
    </Modal>
  );
}
