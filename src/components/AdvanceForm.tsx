'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon, useApp } from './ui';
import { api, today } from '@/lib/client';
import { ProjectSelect, useLists } from './CategorySelect';
import type { Claim } from '@/lib/types';

interface Line { key: string; description: string; qty: string; amount: string }
const blank = (): Line => ({ key: Math.random().toString(36).slice(2), description: '', qty: '1', amount: '' });

/** Request (or edit) a cash advance: purpose, what the money is for line by line, when it is needed, approver. */
export function AdvanceForm({ claim, onSaved }: { claim?: Claim; onSaved?: () => void }) {
  const { user, settings, toast, money } = useApp();
  const router = useRouter();
  const [title, setTitle] = useState(claim?.title ?? '');
  const [lines, setLines] = useState<Line[]>(() => claim?.items?.length
    // An older single-line advance has the purpose as its only line: start the breakdown from its amount.
    ? claim.items.map((i) => ({ key: i.id ?? Math.random().toString(36).slice(2), description: claim.items!.length === 1 && i.description === claim.title ? '' : i.description, qty: String(i.qty ?? 1), amount: String(i.amount) }))
    : [blank()]);
  const total = lines.reduce((s, l) => s + (parseFloat(l.amount) || 0), 0);
  const setLine = (key: string, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const [neededBy, setNeededBy] = useState(claim?.neededBy ?? today());
  const [notes, setNotes] = useState(claim?.notes ?? '');
  const [approverId, setApproverId] = useState<string>(claim ? claim.approverId ?? '' : user.approverId ?? '');
  const [projectId, setProjectId] = useState<string>(claim?.projectId ?? '');
  const { projects } = useLists();
  const [approvers, setApprovers] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { api<{ approvers: { id: string; name: string }[] }>('users').then((r) => setApprovers(r.approvers.filter((a) => a.id !== user.id))).catch(() => {}); }, [user.id]);

  const save = async (submit: boolean) => {
    setErr('');
    const items = lines.filter((l) => l.description.trim() || l.amount).map((l) => ({
      description: l.description.trim() || title.trim(), qty: parseFloat(l.qty) > 0 ? parseFloat(l.qty) : 1, amount: Math.round((parseFloat(l.amount) || 0) * 100) / 100,
    }));
    if (!title.trim()) return setErr('Say what the advance is for, e.g. "Mandalay trip, 3 days".');
    if (!items.length) return setErr('Add at least one item with the amount you need.');
    if (items.some((i) => !(i.amount > 0))) return setErr('Every item needs an amount more than 0.');
    setBusy(submit ? 'submit' : 'save');
    try {
      const body = { title, notes, approverId: approverId || null, projectId: projectId || null, items, neededBy: neededBy || null };
      const id = claim ? claim.id : (await api<{ id: string }>('advances', { body })).id;
      if (claim) await api(`advances/${id}`, { method: 'PUT', body });
      if (submit) await api(`claims/${id}/action`, { body: { action: 'submit' } });
      toast(submit ? 'Advance request submitted' : 'Saved as draft');
      if (claim && onSaved) onSaved(); else router.replace(`/claims/${id}`);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  };

  return (
    <div className="stack has-action-bar">
      {err && <div className="alert error">{err}</div>}
      {claim?.status === 'rejected' && claim.decisionNote && <div className="alert warn"><b>Rejected:</b> {claim.decisionNote}. Change the request and submit it again.</div>}
      <div className="alert info small">A cash advance is money paid to you <b>before</b> you spend it. Afterwards, create an expense claim for what you actually spent and pick this advance: the company then pays any difference, or you return what is left.</div>
      <div className="card card-pad form-grid">
        <label className="field full">Purpose<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Mandalay distributor trip, 3 days" maxLength={200} /></label>
        <label className="field">Needed by<input className="input" type="date" value={neededBy} onChange={(e) => setNeededBy(e.target.value)} /></label>
        <label className="field">Approver
          <select className="input" value={approverId} onChange={(e) => setApproverId(e.target.value)}>
            <option value="">Approval team</option>
            {approvers.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
        <label className="field">Project (optional)<ProjectSelect projects={projects} value={projectId} onChange={setProjectId} current={claim?.projectName} /></label>
        <label className="field">Notes (optional)<input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything the approver should know" maxLength={2000} /></label>
      </div>

      <div className="card">
        <div className="card-head"><h2>What the money is for</h2><div className="num" style={{ fontWeight: 700 }}>{money(total)}</div></div>
        <div className="card-pad stack-sm items">
          <div className="adv-row adv-head tiny muted" style={{ fontWeight: 650, textTransform: 'uppercase', letterSpacing: '.04em' }}>
            <span>Item</span><span>Qty</span><span>Amount ({settings.currency})</span><span />
          </div>
          {lines.map((l) => (
            <div key={l.key} className="adv-row">
              <input className="input desc" value={l.description} onChange={(e) => setLine(l.key, { description: e.target.value })} placeholder="e.g. Hotel, 3 nights" aria-label="Item" maxLength={500} />
              <div className="cell" data-label="Qty"><input className="input num right" inputMode="decimal" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value.replace(/[^\d.]/g, '') })} aria-label="Qty" /></div>
              <div className="cell" data-label={`Amount (${settings.currency})`}><input className="input num right" inputMode="decimal" value={l.amount} onChange={(e) => setLine(l.key, { amount: e.target.value.replace(/[^\d.]/g, '') })} placeholder="0" aria-label="Amount" /></div>
              <button type="button" className="btn ghost icon danger rm" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : [blank()]))} aria-label="Remove item"><Icon name="trash" /></button>
            </div>
          ))}
          <div className="row between wrap">
            <button type="button" className="btn sm" onClick={() => setLines((ls) => [...ls, blank()])}><Icon name="plus" /> Add item</button>
            {total > 0 && <span className="small muted">You are requesting <b>{money(total)}</b>.</span>}
          </div>
        </div>
      </div>
      <div className="action-bar sticky" style={{ justifyContent: 'flex-end' }}>
        {claim && onSaved && <button className="btn" onClick={onSaved} disabled={!!busy}>Cancel</button>}
        <button className="btn" onClick={() => save(false)} disabled={!!busy}>{busy === 'save' ? 'Saving…' : 'Save draft'}</button>
        <button className="btn primary" onClick={() => save(true)} disabled={!!busy}><Icon name="send" />{busy === 'submit' ? 'Submitting…' : 'Submit request'}</button>
      </div>
    </div>
  );
}
