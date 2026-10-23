'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FilePicker, Thumbs, type Pending } from './Attachments';
import { CategorySelect, ProjectSelect, useLists } from './CategorySelect';
import { Icon, useApp } from './ui';
import { api, today } from '@/lib/client';
import type { Attachment, Claim } from '@/lib/types';

interface Approver { id: string; name: string; role: string }
interface Row { key: string; expenseDate: string; invoiceNo: string; categoryId: string; projectId: string; description: string; qty: string; amount: string }

const blank = (): Row => ({ key: Math.random().toString(36).slice(2), expenseDate: today(), invoiceNo: '', categoryId: '', projectId: '', description: '', qty: '1', amount: '' });

/** Create or edit a claim. Files picked before the claim exists are uploaded right after it is saved. */
export function ClaimForm({ claim, onSaved, settleAdvance }: { claim?: Claim; onSaved?: () => void; settleAdvance?: string }) {
  const { user, money, toast, settings } = useApp();
  const router = useRouter();
  const [title, setTitle] = useState(claim?.title ?? '');
  const [notes, setNotes] = useState(claim?.notes ?? '');
  const [approverId, setApproverId] = useState<string>(claim ? claim.approverId ?? '' : user.approverId ?? '');
  const [projectId, setProjectId] = useState<string>(claim?.projectId ?? '');
  const [rows, setRows] = useState<Row[]>(claim?.items?.length
    ? claim.items.map((i) => ({ key: i.id!, expenseDate: i.expenseDate, invoiceNo: i.invoiceNo ?? '', categoryId: i.categoryId ?? '', projectId: i.projectId ?? '', description: i.description, qty: String(i.qty ?? 1), amount: String(i.amount) }))
    : [blank()]);
  const { cats, projects } = useLists();
  const [approvers, setApprovers] = useState<Approver[]>([]);
  const [saved, setSaved] = useState<Attachment[]>(claim?.attachments ?? []);
  const [pending, setPending] = useState<Pending[]>([]);
  const [busy, setBusy] = useState('');
  // Settling a cash advance: my disbursed, unsettled advances (plus the one already linked when editing).
  const [advanceId, setAdvanceId] = useState<string>(claim?.advanceId ?? settleAdvance ?? '');
  const [advances, setAdvances] = useState<Claim[]>([]);
  useEffect(() => {
    api<{ claims: Claim[] }>('claims?scope=mine&kind=advance&status=paid').then((r) => {
      setAdvances(r.claims);
      const a = r.claims.find((x) => x.id === settleAdvance);
      if (a && !claim) setTitle((t) => t || `Settlement of ${a.claimNo} – ${a.title}`);
    }).catch(() => {});
  }, [settleAdvance, claim]);
  const adv = advances.find((a) => a.id === advanceId) ?? (claim?.advanceId === advanceId && claim?.advanceTotal !== null ? { claimNo: claim?.advanceNo, total: claim?.advanceTotal, title: '' } as Claim : undefined);
  const [error, setError] = useState('');

  useEffect(() => {
    api<{ approvers: Approver[] }>('users').then((r) => setApprovers(r.approvers.filter((a) => a.id !== user.id))).catch(() => {});
  }, [user.id]);

  const total = rows.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
  /** The claim's project goes onto every line that had the old one (or none); lines set to another project keep it. */
  const pickProject = (id: string) => {
    setRows((rs) => rs.map((r) => (!r.projectId || r.projectId === projectId ? { ...r, projectId: id } : r)));
    setProjectId(id);
  };
  const set = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const addFiles = (files: File[]) => setPending((p) => [...p, ...files.map((file) => ({ key: Math.random().toString(36).slice(2), file, url: URL.createObjectURL(file) }))]);

  const save = async (submit: boolean) => {
    setError('');
    const items = rows.filter((r) => r.description.trim() || r.amount).map((r) => ({
      expenseDate: r.expenseDate, invoiceNo: r.invoiceNo.trim(), categoryId: r.categoryId || null, projectId: r.projectId || null, description: r.description.trim(), qty: parseFloat(r.qty) > 0 ? parseFloat(r.qty) : 1, amount: Math.round((parseFloat(r.amount) || 0) * 100) / 100,
    }));
    if (!title.trim()) return setError('Give the claim a title, e.g. "Yangon client visit".');
    if (items.some((i) => !i.description)) return setError('Every item needs a description.');
    if (items.some((i) => !(i.amount > 0))) return setError('Every item needs an amount more than 0.');
    if (submit && !items.length) return setError('Add at least one expense item.');
    setBusy(submit ? 'submit' : 'save');
    try {
      const body = { title, notes, approverId: approverId || null, items, advanceId: advanceId || null, projectId: projectId || null };
      const id = claim ? claim.id : (await api<{ id: string }>('claims', { body })).id;
      if (claim) await api(`claims/${id}`, { method: 'PUT', body });
      if (pending.length) {
        for (const p of pending) {
          const fd = new FormData();
          fd.append('file', p.file);
          await api(`claims/${id}/attachments`, { form: fd });
        }
        setPending([]);
      }
      if (submit) await api(`claims/${id}/action`, { body: { action: 'submit' } });
      toast(submit ? 'Submitted for approval' : 'Saved as draft');
      if (claim && onSaved) onSaved(); else router.replace(`/claims/${id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally { setBusy(''); }
  };

  const removeSaved = async (a: Attachment) => {
    if (!confirm(`Remove ${a.filename}?`)) return;
    try { await api(`attachments/${a.id}`, { method: 'DELETE' }); setSaved((s) => s.filter((x) => x.id !== a.id)); }
    catch (e) { setError((e as Error).message); }
  };

  return (
    <div className="stack has-action-bar">
      {error && <div className="alert error">{error}</div>}
      {claim?.status === 'rejected' && claim.decisionNote && <div className="alert warn"><b>Rejected:</b> {claim.decisionNote}. Fix the claim and submit it again.</div>}
      <div className="card card-pad form-grid">
        <label className="field full">Claim title<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Mandalay sales trip, October office supplies" maxLength={200} /></label>
        <label className="field">Approver
          <select className="input" value={approverId} onChange={(e) => setApproverId(e.target.value)}>
            <option value="">Finance / admin team</option>
            {approvers.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
        <label className="field">Project (optional)<ProjectSelect projects={projects} value={projectId} onChange={pickProject} current={claim?.projectName} /></label>
        <label className="field">Notes (optional)<input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Purpose, client…" maxLength={2000} /></label>
        {(advances.length > 0 || advanceId) && (
          <label className="field full">Settle a cash advance (optional)
            <select className="input" value={advanceId} onChange={(e) => { setAdvanceId(e.target.value); const a = advances.find((x) => x.id === e.target.value); if (a?.projectId && !projectId) pickProject(a.projectId); }}>
              <option value="">No — a normal expense claim</option>
              {advances.map((a) => <option key={a.id} value={a.id}>{a.claimNo} · {a.title} · {money(a.total)}</option>)}
              {claim?.advanceId && !advances.some((a) => a.id === claim.advanceId) && <option value={claim.advanceId}>{claim.advanceNo}</option>}
            </select>
          </label>
        )}
      </div>

      <div className="card">
        <div className="card-head"><h2>Expense items</h2><div className="num" style={{ fontWeight: 700 }}>{money(total)}</div></div>
        {adv && adv.total !== null && (
          <div className="card-pad" style={{ paddingBottom: 0 }}>
            <div className="alert info small">Settles advance <b>{adv.claimNo}</b> ({money(adv.total)}). {total > adv.total ? <>The company will pay you the difference: <b>{money(total - adv.total)}</b>.</> : total < adv.total ? <>You will return the unused part: <b>{money(adv.total - total)}</b>.</> : <>Expenses equal the advance; nothing to pay or return.</>}</div>
          </div>
        )}
        <div className="card-pad stack-sm items">
          <div className="item-row item-head tiny muted" style={{ fontWeight: 650, textTransform: 'uppercase', letterSpacing: '.04em' }}>
            <span>Date</span><span>Invoice No</span><span>Category</span><span>Project</span><span>Description</span><span>Qty</span><span>Amount ({settings.currency})</span><span />
          </div>
          {rows.map((r) => (
            <div key={r.key} className="item-row">
              <input className="input" type="date" value={r.expenseDate} onChange={(e) => set(r.key, { expenseDate: e.target.value })} aria-label="Date" max={today()} />
              <input className="input" value={r.invoiceNo} onChange={(e) => set(r.key, { invoiceNo: e.target.value })} placeholder="Invoice no" aria-label="Invoice No" maxLength={60} />
              <CategorySelect cats={cats} value={r.categoryId} onChange={(v) => set(r.key, { categoryId: v })} />
              <ProjectSelect projects={projects} value={r.projectId} onChange={(v) => set(r.key, { projectId: v })} current={claim?.items?.find((i) => i.projectId === r.projectId)?.projectName} />
              <input className="input desc" value={r.description} onChange={(e) => set(r.key, { description: e.target.value })} placeholder="What was it for?" aria-label="Description" maxLength={500} />
              <div className="cell" data-label="Qty"><input className="input num right" inputMode="decimal" value={r.qty} onChange={(e) => set(r.key, { qty: e.target.value.replace(/[^\d.]/g, '') })} placeholder="Qty" aria-label="Qty" /></div>
              <div className="cell" data-label={`Amount (${settings.currency})`}><input className="input num right" inputMode="decimal" value={r.amount} onChange={(e) => set(r.key, { amount: e.target.value.replace(/[^\d.]/g, '') })} placeholder="0" aria-label="Amount" /></div>
              <button type="button" className="btn ghost icon danger rm" onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : [{ ...blank(), projectId }]))} aria-label="Remove item"><Icon name="trash" /></button>
            </div>
          ))}
          <div><button type="button" className="btn sm" onClick={() => setRows((rs) => [...rs, { ...blank(), expenseDate: rs[rs.length - 1]?.expenseDate || today(), categoryId: rs[rs.length - 1]?.categoryId || '', projectId: rs[rs.length - 1]?.projectId || projectId }])}><Icon name="plus" /> Add item</button></div>
        </div>
      </div>

      <div className="card">
        <div className="card-head"><h2>Receipts & photos</h2><span className="tiny muted">{saved.length + pending.length} file(s)</span></div>
        <div className="card-pad stack">
          <Thumbs saved={saved} pending={pending} onRemove={removeSaved} onRemovePending={(p) => setPending((x) => x.filter((y) => y.key !== p.key))} />
          <FilePicker onFiles={addFiles} />
        </div>
      </div>

      <div className="action-bar sticky" style={{ justifyContent: 'flex-end' }}>
        {claim && onSaved && <button className="btn" onClick={onSaved} disabled={!!busy}>Cancel</button>}
        <button className="btn" onClick={() => save(false)} disabled={!!busy}>{busy === 'save' ? 'Saving…' : 'Save draft'}</button>
        <button className="btn primary" onClick={() => save(true)} disabled={!!busy}><Icon name="send" />{busy === 'submit' ? 'Submitting…' : 'Submit for approval'}</button>
      </div>
    </div>
  );
}
