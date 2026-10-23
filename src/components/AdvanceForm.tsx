'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon, useApp } from './ui';
import { api, today } from '@/lib/client';
import type { Claim } from '@/lib/types';

/** Request (or edit) a cash advance: purpose, amount, when it is needed, approver. */
export function AdvanceForm({ claim, onSaved }: { claim?: Claim; onSaved?: () => void }) {
  const { user, settings, toast, money } = useApp();
  const router = useRouter();
  const [title, setTitle] = useState(claim?.title ?? '');
  const [amount, setAmount] = useState(claim ? String(claim.total) : '');
  const [neededBy, setNeededBy] = useState(claim?.neededBy ?? today());
  const [notes, setNotes] = useState(claim?.notes ?? '');
  const [approverId, setApproverId] = useState<string>(claim ? claim.approverId ?? '' : user.approverId ?? '');
  const [approvers, setApprovers] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { api<{ approvers: { id: string; name: string }[] }>('users').then((r) => setApprovers(r.approvers.filter((a) => a.id !== user.id))).catch(() => {}); }, [user.id]);

  const save = async (submit: boolean) => {
    setErr('');
    const n = Math.round((parseFloat(amount) || 0) * 100) / 100;
    if (!title.trim()) return setErr('Say what the advance is for, e.g. "Mandalay trip, 3 days".');
    if (!(n > 0)) return setErr('Enter the amount you need.');
    setBusy(submit ? 'submit' : 'save');
    try {
      const body = { title, notes, approverId: approverId || null, amount: n, neededBy: neededBy || null };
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
        <label className="field">Amount ({settings.currency})<input className="input num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} placeholder="0" /></label>
        <label className="field">Needed by<input className="input" type="date" value={neededBy} onChange={(e) => setNeededBy(e.target.value)} /></label>
        <label className="field">Approver
          <select className="input" value={approverId} onChange={(e) => setApproverId(e.target.value)}>
            <option value="">Approval team</option>
            {approvers.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
        <label className="field">Notes (optional)<input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Breakdown, e.g. hotel 300,000 + transport 150,000" maxLength={2000} /></label>
        {Number(amount) > 0 && <div className="full small muted">You are requesting <b>{money(Number(amount))}</b>.</div>}
      </div>
      <div className="action-bar sticky" style={{ justifyContent: 'flex-end' }}>
        {claim && onSaved && <button className="btn" onClick={onSaved} disabled={!!busy}>Cancel</button>}
        <button className="btn" onClick={() => save(false)} disabled={!!busy}>{busy === 'save' ? 'Saving…' : 'Save draft'}</button>
        <button className="btn primary" onClick={() => save(true)} disabled={!!busy}><Icon name="send" />{busy === 'submit' ? 'Submitting…' : 'Submit request'}</button>
      </div>
    </div>
  );
}
