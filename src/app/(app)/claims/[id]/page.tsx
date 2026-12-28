'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { ClaimForm } from '@/components/ClaimForm';
import { AdvanceForm } from '@/components/AdvanceForm';
import { FilePicker, Thumbs } from '@/components/Attachments';
import { Icon, Loading, Modal, StatusBadge, useApp, useLoad } from '@/components/ui';
import { api, downloadUrl, fmtDate, fmtDateTime, shareUrl, today } from '@/lib/client';
import type { Claim, Fund, PayMethod } from '@/lib/types';
import { BackButton } from '@/components/BackButton';

type Actions = Record<'edit' | 'submit' | 'withdraw' | 'cancel' | 'delete' | 'approve' | 'reject' | 'pay' | 'unpay' | 'settle', boolean>;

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
  const [pdfBusy, setPdfBusy] = useState<'' | 'form' | 'share' | 'settlement' | 'voucher'>('');
  const [pdfErr, setPdfErr] = useState<{ message: string; retry: () => void } | null>(null);

  if (error) return <div className="page"><div className="alert error">{error}</div></div>;
  if (!data) return <Loading />;
  const { claim: c, actions: a } = data;

  if (editing) return (
    <div className="page">
      <div className="page-head"><div className="row"><button className="btn ghost icon" onClick={() => setEditing(false)} aria-label="Back"><Icon name="arrowLeft" /></button><h1>Edit {c.claimNo}</h1></div></div>
      {c.kind === 'advance' ? <AdvanceForm claim={c} onSaved={() => { setEditing(false); reload(); }} /> : <ClaimForm claim={c} onSaved={() => { setEditing(false); reload(); }} />}
    </div>
  );

  const act = async (action: string, extra: Record<string, unknown> = {}, msg = 'Done') => {
    setBusy(true); setErr('');
    try {
      const r = await api<{ claim: Claim; actions: Actions }>(`claims/${id}/action`, { body: { action, ...extra } });
      setData(r); setDialog(''); toast(msg);
    } catch (e) {
      // The buttons sit at the bottom of the page: show why it did not work there and at the top, not only up here.
      const m = (e as Error).message;
      setErr(m); toast(m);
      if (!dialog) window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally { setBusy(false); }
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
  const runPdf = async (kind: 'form' | 'share' | 'settlement' | 'voucher', fn: () => Promise<void>) => {
    setPdfBusy(kind); setPdfErr(null);
    try {
      await fn();
    } catch (e) {
      const m = (e as Error).message || 'Could not generate or save the PDF.';
      setPdfErr({ message: m, retry: () => { void runPdf(kind, fn); } });
      toast(m);
    } finally {
      setPdfBusy('');
    }
  };
  const downloadClaimForm = () => runPdf('form', async () => {
    const r = await downloadUrl(`/api/claims/${c.id}/form`, `${c.claimNo}.pdf`);
    toast(r.location ? `Saved ${r.filename} to ${r.location}` : `Downloaded ${r.filename}`);
  });
  const shareClaimForm = () => runPdf('share', async () => {
    const r = await shareUrl(`/api/claims/${c.id}/form`, `${c.claimNo}.pdf`);
    if (!r.shared && !r.cancelled) toast(`Downloaded ${r.filename}`);
  });
  const downloadSettlement = () => runPdf('settlement', async () => {
    const r = await downloadUrl(`/api/claims/${c.id}/settlement-form`, `Advance-Settlement-${c.claimNo}.pdf`);
    toast(r.location ? `Saved ${r.filename} to ${r.location}` : `Downloaded ${r.filename}`);
  });
  const downloadVoucher = () => runPdf('voucher', async () => {
    const r = await downloadUrl(`/api/claims/${c.id}/voucher`, `Voucher-${c.claimNo}.pdf`);
    toast(r.location ? `Saved ${r.filename} to ${r.location}` : `Downloaded ${r.filename}`);
  });
  const canUpload = a.edit || (c.userId === user.id && c.status === 'submitted') || can('claim.pay') || can('claim.approve_any');
  const anyAction = Object.values(a).some(Boolean);

  return (
    <div className={`page stack${anyAction ? ' has-action-bar' : ''}`}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div className="row" style={{ minWidth: 0 }}>
          <BackButton fallback={c.kind === 'advance' ? '/advances' : '/claims'} />
          <div style={{ minWidth: 0 }}>
            <div className="row wrap" style={{ gap: 8 }}>{c.kind === 'advance' && <span className="badge t-amber">Cash advance</span>}<h1 className="ellipsis">{c.title}</h1><StatusBadge status={c.status} kind={c.kind} /></div>
            <div className="muted small">{c.claimNo} · {c.userName}{c.department ? ` · ${c.department}` : ''}{c.projectId && <> · Project {can('project.manage') || can('report.view_all') ? <Link href={`/projects/${c.projectId}`}>{c.projectCode ? `${c.projectCode} ` : ''}{c.projectName}</Link> : <b>{c.projectCode ? `${c.projectCode} ` : ''}{c.projectName}</b>}</>}</div>
          </div>
        </div>
        <div className="row wrap" style={{ gap: 10 }}>
          {c.status !== 'draft' && <button className="btn sm" onClick={downloadClaimForm} disabled={!!pdfBusy}><Icon name="download" /> {pdfBusy === 'form' ? 'Downloading…' : 'Download Claim Form (PDF)'}</button>}
          {c.status !== 'draft' && <button className="btn sm" onClick={shareClaimForm} disabled={!!pdfBusy}><Icon name="share" /> {pdfBusy === 'share' ? 'Sharing…' : 'Share'}</button>}
          {c.status !== 'draft' && (c.kind === 'advance' || c.advanceId) && <button className="btn sm" onClick={downloadSettlement} disabled={!!pdfBusy}><Icon name="file" /> {pdfBusy === 'settlement' ? 'Downloading…' : 'Settlement form (PDF)'}</button>}
          {c.status !== 'draft' && <button className="btn sm" onClick={downloadVoucher} disabled={!!pdfBusy}><Icon name="file" /> {pdfBusy === 'voucher' ? 'Downloading…' : 'Voucher (PDF)'}</button>}
          <div className="num" style={{ fontSize: 24, fontWeight: 750 }}>{money(c.total)}</div>
        </div>
      </div>

      {err && <div className="alert error">{err}</div>}
      {pdfErr && (
        <div className="alert error row between wrap" role="alert" style={{ gap: 10 }}>
          <span>{pdfErr.message}</span>
          <button className="btn sm" type="button" onClick={pdfErr.retry} disabled={!!pdfBusy}>Retry</button>
        </div>
      )}
      {c.status === 'rejected' && <div className="alert error"><b>Rejected by {c.decidedByName}:</b> {c.decisionNote}</div>}
      {c.status === 'submitted' && <div className="alert info">Waiting for {c.stages.length > 1 ? `level ${c.stage + 1} of ${c.stages.length}: ` : ''}<b>{c.approverName || c.approverRoleName || c.stages[c.stage]?.label || 'the approval team'}</b>{c.approverRoleName ? ' (anyone with this role)' : ''}{c.userId !== user.id && c.waitingNames?.length ? ` · ${c.waitingNames.join(', ')}` : ''}.</div>}
      {c.status === 'submitted' && c.userId === user.id && (a.approve
        ? <div className="alert warn small"><b>This is your own request, and you can approve it</b> with the Approve button{c.stages[c.stage]?.selfOk ? ' (nobody else can approve this level)' : ' (your role can approve any request)'}. The history records it as your own. An admin can change this in Settings → Approval workflow.</div>
        : <div className="alert warn small"><b>This is your own request, so you cannot approve it.</b> {c.waitingNames?.length ? <>It needs approval from: <b>{c.waitingNames.join(', ')}</b>. The Approve button appears when one of them signs in and opens it.</> : 'No one can approve it yet: ask an admin.'} Edit takes it back to draft; submitting again returns it to the same approver.</div>)}
      {c.status === 'approved' && <div className="alert info">Approved by {c.decidedByName}{c.decisionNote ? ` — “${c.decisionNote}”` : ''}. {c.kind === 'advance' ? 'Waiting to be disbursed.' : c.advanceId ? 'Waiting for settlement by finance.' : 'Waiting for payment.'}</div>}
      {c.kind === 'advance' && c.status === 'paid' && (
        <div className="alert warn">Disbursed {fmtDate(c.paidAt)} by {c.payMethodName}{c.fundName ? ` (${c.fundName})` : ''}. <b>Not settled yet.</b> {c.settlement
          ? <>Being settled by <Link href={`/claims/${c.settlement.id}`}>{c.settlement.claimNo}</Link> ({c.settlement.status}).</>
          : <>After spending it, settle it with an expense claim{a.settle ? ' — use “Settle with expense claim” below' : ''}.</>}</div>
      )}
      {c.kind === 'advance' && c.status === 'settled' && c.settlement && <div className="alert ok">Settled by <Link href={`/claims/${c.settlement.id}`}>{c.settlement.claimNo}</Link> (expenses {money(c.settlement.total)}). {(c.settlement.payAmount ?? 0) > 0 ? `The company paid the difference: ${money(c.settlement.payAmount ?? 0)}.` : (c.settlement.payAmount ?? 0) < 0 ? `${c.userName} returned ${money(-(c.settlement.payAmount ?? 0))}.` : 'No difference.'}</div>}
      {c.advanceId && c.advanceTotal !== null && (
        <div className="card card-pad">
          <div className="row between wrap small"><span>Settles cash advance <Link href={`/claims/${c.advanceId}`}><b>{c.advanceNo}</b></Link></span><span className="num">{money(c.advanceTotal)}</span></div>
          <div className="row between wrap small"><span>Expenses on this claim</span><span className="num">{money(c.total)}</span></div>
          <div className="row between wrap" style={{ marginTop: 6, fontWeight: 700 }}>
            <span>{c.total >= c.advanceTotal ? 'Company pays the employee' : 'Employee returns'}</span><span className="num" style={{ color: 'var(--primary)' }}>{money(Math.abs(c.total - c.advanceTotal))}</span>
          </div>
        </div>
      )}
      {c.status === 'paid' && c.kind !== 'advance' && <div className="alert ok">{c.advanceId ? 'Settled' : 'Paid'} {fmtDate(c.paidAt)} by {c.payMethodName}{c.fundId ? <> (<Link href={`/petty-cash/${c.fundId}`}>{c.fundName}</Link>)</> : null}{c.payRef ? ` · Ref ${c.payRef}` : ''}{c.paidByName ? ` · by ${c.paidByName}` : ''}.</div>}

      <div className="grid two" style={{ alignItems: 'start' }}>
        <div className="stack">
          <div className="card">
            <div className="card-head"><h2>{c.kind === 'advance' ? 'Advance details' : 'Expense items'}</h2><span className="tiny muted">{c.kind === 'advance' ? (c.neededBy ? `needed by ${fmtDate(c.neededBy)}` : '') : `${c.items?.length} item(s)`}</span></div>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Date</th><th>Description</th><th className="right">Amount</th></tr></thead>
                <tbody>
                  {c.items?.map((i) => (
                    <tr key={i.id}>
                      <td className="small" style={{ whiteSpace: 'nowrap' }}>{fmtDate(i.expenseDate)}</td>
                      <td><div>{i.description}</div>{(i.categoryName || i.projectName || i.invoiceNo || (i.qty ?? 1) !== 1) && <div className="tiny muted">{[i.invoiceNo && `Inv ${i.invoiceNo}`, (i.qty ?? 1) !== 1 && `Qty ${i.qty}`, i.categoryName, i.projectName && `Project: ${i.projectName}`].filter(Boolean).join(' · ')}</div>}</td>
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

      {err && !dialog && anyAction && <div className="alert error" role="alert">{err}</div>}
      {anyAction && (
        <div className="action-bar sticky">
          {a.approve && <button className="btn success" onClick={() => setDialog('approve')} disabled={busy}><Icon name="check" /> Approve</button>}
          {a.reject && <button className="btn danger" onClick={() => setDialog('reject')} disabled={busy}>Reject</button>}
          {a.pay && <button className="btn primary" onClick={() => setDialog('pay')} disabled={busy}><Icon name="wallet" /> {c.kind === 'advance' ? 'Disburse' : c.advanceId ? 'Settle' : 'Pay'}</button>}
          {a.settle && !c.settlement && <button className="btn primary" onClick={() => router.push(`/claims/new?advance=${c.id}`)}><Icon name="receipt" /> Settle with expense claim</button>}
          {a.submit && <button className="btn primary" onClick={() => act('submit', {}, 'Submitted for approval')} disabled={busy}><Icon name="send" /> Submit</button>}
          {a.edit && <button className="btn" onClick={() => setEditing(true)}>Edit</button>}
          {a.withdraw && <button className="btn" onClick={() => act('withdraw', {}, 'Moved back to draft: edit it, then Submit again')} disabled={busy} title="Takes it back to draft so you can edit it">Edit</button>}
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
  // Settling an advance moves only the difference (negative = cash coming back).
  const amount = claim.advanceTotal !== null && claim.advanceId ? claim.total - claim.advanceTotal : claim.total;
  const verb = claim.kind === 'advance' ? 'Disburse' : claim.advanceId ? (amount > 0 ? 'Pay difference' : amount < 0 ? 'Receive return' : 'Settle') : 'Pay';
  const short = petty && fund && amount > 0 && fund.balance < amount;
  return (
    <Modal title={`${claim.kind === 'advance' ? 'Disburse' : claim.advanceId ? 'Settle' : 'Pay'} ${claim.claimNo}`} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Close</button>
      <button className="btn primary" disabled={busy || !m || !!short || (petty && !fund)} onClick={() => onPay({ method: m!.key, fundId: petty ? fund!.id : null, ref, date })}>{busy ? 'Saving…' : `${verb}${amount ? ` ${money(Math.abs(amount))}` : ''}`}</button>
    </>}>
      <div className="stack">
        {err && <div className="alert error">{err}</div>}
        {claim.advanceId && claim.advanceTotal !== null && (
          <div className="alert info small">Advance {claim.advanceNo}: {money(claim.advanceTotal)} · expenses {money(claim.total)} → {amount > 0 ? <>pay the employee <b>{money(amount)}</b></> : amount < 0 ? <>the employee returns <b>{money(-amount)}</b> (choose how it comes back)</> : <>nothing to pay or return</>}.</div>
        )}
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
              {fund && <div className={`alert ${short ? 'error' : 'info'}`}>{short ? `Not enough cash: ${fund.name} has ${money(fund.balance)}. Top it up first.` : `Balance after: ${money(fund.balance - amount)}`}</div>}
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
