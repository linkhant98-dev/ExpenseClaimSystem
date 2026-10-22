'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { ClaimForm } from '@/components/ClaimForm';
import { FilePicker, Thumbs } from '@/components/Attachments';
import { Icon, Loading, Modal, StatusBadge, useApp, useLoad } from '@/components/ui';
import { api, fmtDate, fmtDateTime, today } from '@/lib/client';
import type { Claim, Fund, PayMethod } from '@/lib/types';

type Actions = Record<'edit' | 'submit' | 'withdraw' | 'cancel' | 'delete' | 'approve' | 'reject' | 'pay' | 'unpay', boolean>;

export default function ClaimPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { money, toast, user, can } = useApp();
  const { data, error, setData, reload } = useLoad(() => api<{ claim: Claim; actions: Actions }>(`claims/${id}`), [id]);
  const [editing, setEditing] = useState(false);
  const [dialog, setDialog] = useState<'' | 'approve' | 'reject' | 'pay' | 'unpay'>('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [uploading, setUploading] = useState(false);

  if (error) return <div className="page"><div className="alert error">{error}</div></div>;
  if (!data) return <Loading />;
  const { claim: c, actions: a } = data;

  if (editing) return (
    <div className="page">
      <div className="page-head"><div className="row"><button className="btn ghost icon" onClick={() => setEditing(false)} aria-label="Back"><Icon name="arrowLeft" /></button><h1>Edit {c.claimNo}</h1></div></div>
      <ClaimForm claim={c} onSaved={() => { setEditing(false); reload(); }} />
    </div>
  );

  const act = async (action: string, extra: Record<string, unknown> = {}, msg = 'Done') => {
    setBusy(true); setErr('');
    try {
      const r = await api<{ claim: Claim; actions: Actions }>(`claims/${id}/action`, { body: { action, ...extra } });
      setData(r); setDialog(''); toast(msg);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const upload = async (files: File[]) => {
    setUploading(true); setErr('');
    try {
      for (const f of files) { const fd = new FormData(); fd.append('file', f); await api(`claims/${id}/attachments`, { form: fd }); }
      reload(); toast('Uploaded');
    } catch (e) { setErr((e as Error).message); } finally { setUploading(false); }
  };
  const del = async () => {
    if (!confirm('Delete this draft? This cannot be undone.')) return;
    try { await api(`claims/${id}`, { method: 'DELETE' }); toast('Draft deleted'); router.replace('/claims'); } catch (e) { setErr((e as Error).message); }
  };
  const canUpload = a.edit || (c.userId === user.id && c.status === 'submitted') || can('claim.pay') || can('claim.approve_any');
  const anyAction = Object.values(a).some(Boolean);

  return (
    <div className={`page stack${anyAction ? ' has-action-bar' : ''}`}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div className="row" style={{ minWidth: 0 }}>
          <button className="btn ghost icon" onClick={() => router.back()} aria-label="Back"><Icon name="arrowLeft" /></button>
          <div style={{ minWidth: 0 }}>
            <div className="row wrap" style={{ gap: 8 }}><h1 className="ellipsis">{c.title}</h1><StatusBadge status={c.status} /></div>
            <div className="muted small">{c.claimNo} · {c.userName}{c.department ? ` · ${c.department}` : ''}</div>
          </div>
        </div>
        <div className="num" style={{ fontSize: 24, fontWeight: 750 }}>{money(c.total)}</div>
      </div>

      {err && <div className="alert error">{err}</div>}
      {c.status === 'rejected' && <div className="alert error"><b>Rejected by {c.decidedByName}:</b> {c.decisionNote}</div>}
      {c.status === 'submitted' && <div className="alert info">Waiting for {c.stages.length > 1 ? `level ${c.stage + 1} of ${c.stages.length}: ` : ''}<b>{c.approverName || c.approverRoleName || c.stages[c.stage]?.label || 'the approval team'}</b>{c.approverRoleName ? ' (anyone with this role)' : ''}.</div>}
      {c.status === 'approved' && <div className="alert info">Approved by {c.decidedByName}{c.decisionNote ? ` — “${c.decisionNote}”` : ''}. Waiting for payment.</div>}
      {c.status === 'paid' && <div className="alert ok">Paid {fmtDate(c.paidAt)} by {c.payMethodName}{c.fundId ? <> (<Link href={`/petty-cash/${c.fundId}`}>{c.fundName}</Link>)</> : null}{c.payRef ? ` · Ref ${c.payRef}` : ''}{c.paidByName ? ` · by ${c.paidByName}` : ''}.</div>}

      <div className="grid two" style={{ alignItems: 'start' }}>
        <div className="stack">
          <div className="card">
            <div className="card-head"><h2>Expense items</h2><span className="tiny muted">{c.items?.length} item(s)</span></div>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Date</th><th>Description</th><th className="right">Amount</th></tr></thead>
                <tbody>
                  {c.items?.map((i) => (
                    <tr key={i.id}>
                      <td className="small" style={{ whiteSpace: 'nowrap' }}>{fmtDate(i.expenseDate)}</td>
                      <td><div>{i.description}</div>{i.categoryName && <div className="tiny muted">{i.categoryName}</div>}</td>
                      <td className="right num" style={{ fontWeight: 600 }}>{money(i.amount)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><td colSpan={2}>Total</td><td className="right num">{money(c.total)}</td></tr></tfoot>
              </table>
            </div>
          </div>
          <div className="card">
            <div className="card-head"><h2>Receipts & photos</h2><span className="tiny muted">{c.attachments?.length} file(s)</span></div>
            <div className="card-pad stack">
              {!c.attachments?.length && <div className="muted small">No receipts attached.</div>}
              <Thumbs saved={c.attachments} onRemove={a.edit ? async (x) => { if (confirm(`Remove ${x.filename}?`)) { await api(`attachments/${x.id}`, { method: 'DELETE' }); reload(); } } : undefined} />
              {canUpload && <FilePicker onFiles={upload} busy={uploading} />}
            </div>
          </div>
        </div>

        <div className="stack">
          <div className="card card-pad stack-sm small">
            <Info k="Employee" v={c.userName} />
            {c.stages.length === 0 && <Info k="Approver" v={c.approverName || 'Approval team'} />}
            {c.level1At && <Info k="First approval" v={`${c.level1ByName} · ${fmtDate(c.level1At)}`} />}
            <Info k="Created" v={fmtDateTime(c.createdAt)} />
            {c.submittedAt && <Info k="Submitted" v={fmtDateTime(c.submittedAt)} />}
            {c.decidedAt && <Info k={c.status === 'rejected' ? 'Rejected' : 'Approved'} v={`${fmtDateTime(c.decidedAt)} · ${c.decidedByName}`} />}
            {c.notes && <Info k="Notes" v={c.notes} />}
          </div>
          {c.stages.length > 0 && (
            <div className="card">
              <div className="card-head"><h2>Approval route</h2><span className="tiny muted">{c.stages.length} level{c.stages.length > 1 ? 's' : ''}</span></div>
              {c.stages.map((st, i) => {
                const done = c.approvals?.find((a) => a.stage === i);
                const current = c.status === 'submitted' && i === c.stage;
                return (
                  <div key={i} className="list-item">
                    <div className={`step-num${done || ['approved', 'paid'].includes(c.status) ? ' done' : ''}`}>{done || ['approved', 'paid'].includes(c.status) ? <Icon name="check" size={16} /> : i + 1}</div>
                    <div className="grow">
                      <div style={{ fontWeight: 600 }}>{st.label}</div>
                      <div className="tiny muted">{done ? `Approved by ${done.userName} · ${fmtDateTime(done.at)}` : current ? 'Waiting now' : c.status === 'rejected' && i >= c.stage ? 'Not reached' : ['approved', 'paid'].includes(c.status) ? 'Approved' : 'Next'}</div>
                      {done?.note && <div className="small">“{done.note}”</div>}
                    </div>
                    {current && <span className="badge t-amber">Pending</span>}
                  </div>
                );
              })}
            </div>
          )}
          <div className="card">
            <div className="card-head"><h2>History</h2></div>
            <div className="card-pad">
              <ul className="timeline">
                {c.events?.map((e) => (
                  <li key={e.id}><div style={{ fontWeight: 600, fontSize: 14 }}>{e.action}</div><div className="tiny muted">{e.userName} · {fmtDateTime(e.at)}</div>{e.note && <div className="small" style={{ marginTop: 2 }}>“{e.note}”</div>}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>

      {anyAction && (
        <div className="action-bar sticky">
          {a.approve && <button className="btn success" onClick={() => setDialog('approve')} disabled={busy}><Icon name="check" /> Approve</button>}
          {a.reject && <button className="btn danger" onClick={() => setDialog('reject')} disabled={busy}>Reject</button>}
          {a.pay && <button className="btn primary" onClick={() => setDialog('pay')} disabled={busy}><Icon name="wallet" /> Pay</button>}
          {a.submit && <button className="btn primary" onClick={() => act('submit', {}, 'Submitted for approval')} disabled={busy}><Icon name="send" /> Submit</button>}
          {a.edit && <button className="btn" onClick={() => setEditing(true)}>Edit</button>}
          {a.withdraw && <button className="btn" onClick={() => act('withdraw', {}, 'Moved back to draft')} disabled={busy}>Withdraw</button>}
          {a.unpay && <button className="btn" onClick={() => setDialog('unpay')} disabled={busy}>Undo payment</button>}
          {a.cancel && !a.delete && <button className="btn danger" onClick={() => confirm('Cancel this claim?') && act('cancel', {}, 'Claim cancelled')} disabled={busy}>Cancel claim</button>}
          {a.delete && <button className="btn danger" onClick={del} disabled={busy}><Icon name="trash" /> Delete</button>}
        </div>
      )}

      {(dialog === 'approve' || dialog === 'reject' || dialog === 'unpay') && <NoteDialog kind={dialog} claim={c} busy={busy} err={err} onClose={() => { setDialog(''); setErr(''); }}
        onDone={(note) => act(dialog, { note }, dialog === 'approve' ? 'Claim approved' : dialog === 'reject' ? 'Claim rejected' : 'Payment undone')} />}
      {dialog === 'pay' && <PayDialog claim={c} busy={busy} err={err} onClose={() => { setDialog(''); setErr(''); }} onPay={(pay) => act('pay', { pay }, 'Marked as paid')} />}
    </div>
  );
}

function Info({ k, v }: { k: string; v: string }) {
  return <div className="row between" style={{ alignItems: 'flex-start' }}><span className="muted">{k}</span><span className="right" style={{ fontWeight: 550, maxWidth: '65%' }}>{v}</span></div>;
}

function NoteDialog({ kind, claim, busy, err, onClose, onDone }: { kind: 'approve' | 'reject' | 'unpay'; claim: Claim; busy: boolean; err: string; onClose: () => void; onDone: (note: string) => void }) {
  const { money } = useApp();
  const [note, setNote] = useState('');
  const t = { approve: ['Approve claim', 'Comment (optional)', 'Approve'], reject: ['Reject claim', 'Reason (the employee sees this)', 'Reject'], unpay: ['Undo payment', 'Reason (optional)', 'Undo payment'] }[kind];
  return (
    <Modal title={t[0]} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Close</button>
      <button className={`btn ${kind === 'approve' ? 'success' : 'danger solid'}`} disabled={busy || (kind === 'reject' && !note.trim())} onClick={() => onDone(note)}>{busy ? 'Saving…' : t[2]}</button>
    </>}>
      <div className="stack">
        {err && <div className="alert error">{err}</div>}
        <div className="small"><b>{claim.claimNo}</b> · {claim.userName} · <b>{money(claim.total)}</b></div>
        {kind === 'unpay' && claim.fundId && <div className="alert warn">{money(claim.total)} will be put back into {claim.fundName} with a reversal line.</div>}
        <label className="field">{t[1]}<textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} autoFocus maxLength={1000} /></label>
      </div>
    </Modal>
  );
}

interface Method { key: string; name: string; kind: 'petty_cash' | 'other'; refLabel: string }
function PayDialog({ claim, busy, err, onClose, onPay }: { claim: Claim; busy: boolean; err: string; onClose: () => void; onPay: (p: { method: PayMethod; fundId: string | null; ref: string; date: string }) => void }) {
  const { money } = useApp();
  const { data } = useLoad(() => Promise.all([api<{ funds: Fund[] }>('funds?active=1'), api<{ methods: Method[] }>('lists/payment-methods')]), []);
  const [methodKey, setMethodKey] = useState('');
  const [fundId, setFundId] = useState('');
  const [ref, setRef] = useState('');
  const [date, setDate] = useState(today());
  const funds = data?.[0].funds ?? [], methods = data?.[1].methods ?? [];
  const m = methods.find((x) => x.key === methodKey) ?? methods[0];
  const petty = m?.kind === 'petty_cash';
  const fund = funds.find((f) => f.id === (fundId || funds[0]?.id));
  const short = petty && fund && fund.balance < claim.total;
  return (
    <Modal title={`Pay ${claim.claimNo}`} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Close</button>
      <button className="btn primary" disabled={busy || !m || !!short || (petty && !fund)} onClick={() => onPay({ method: m!.key, fundId: petty ? fund!.id : null, ref, date })}>{busy ? 'Saving…' : `Pay ${money(claim.total)}`}</button>
    </>}>
      <div className="stack">
        {err && <div className="alert error">{err}</div>}
        {!data ? <Loading /> : <>
          <div className="chips" role="radiogroup" aria-label="Payment method">
            {methods.map((x) => <button key={x.key} type="button" role="radio" aria-checked={m?.key === x.key} className={`chip${m?.key === x.key ? ' on' : ''}`} onClick={() => setMethodKey(x.key)}>{x.name}</button>)}
          </div>
          {petty && (funds.length === 0 ? <div className="alert warn">No petty cash fund yet. <Link href="/petty-cash">Create one</Link> first.</div> : (
            <>
              <label className="field">Fund
                <select className="input" value={fund?.id ?? ''} onChange={(e) => setFundId(e.target.value)}>
                  {funds.map((f) => <option key={f.id} value={f.id}>{f.name} — balance {money(f.balance)}</option>)}
                </select>
              </label>
              {fund && <div className={`alert ${short ? 'error' : 'info'}`}>{short ? `Not enough cash: ${fund.name} has ${money(fund.balance)}. Top it up first.` : `Balance after paying: ${money(fund.balance - claim.total)}`}</div>}
            </>
          ))}
          <div className="form-grid">
            <label className="field">Payment date<input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
            <label className="field">{m?.refLabel || 'Reference'} (optional)<input className="input" value={ref} onChange={(e) => setRef(e.target.value)} /></label>
          </div>
        </>}
      </div>
    </Modal>
  );
}
