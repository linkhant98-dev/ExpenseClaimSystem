'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { FundDialog } from '@/components/FundDialog';
import { Empty, Icon, Kpi, Loading, Modal, useApp, useLoad } from '@/components/ui';
import { api, downloadUrl, fmtDate, today } from '@/lib/client';
import type { Fund, PettyTxn } from '@/lib/types';

const KIND: Record<string, [string, string]> = { topup: ['Top-up', 't-green'], payout: ['Claim paid', 't-blue'], adjust: ['Adjustment', 't-amber'], reversal: ['Reversal', 't-gray'], return: ['Advance returned', 't-green'] };

export default function FundPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, money, toast, can } = useApp();
  const mgr = can('petty.manage');
  const now = new Date();
  const [from, setFrom] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`);
  const [to, setTo] = useState(today());
  const { data, error, reload } = useLoad(() => api<{ fund: Fund; opening: number; txns: PettyTxn[] }>(`funds/${id}?from=${from}&to=${to}`), [id, from, to]);
  const [dialog, setDialog] = useState<'' | 'topup' | 'adjust' | 'edit'>('');

  if (error) return <div className="page"><div className="alert error">{error}</div></div>;
  if (!data) return <Loading />;
  const f = data.fund;
  const inSum = data.txns.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
  const outSum = data.txns.filter((t) => t.amount < 0).reduce((s, t) => s - t.amount, 0);
  const low = f.lowThreshold > 0 && f.balance <= f.lowThreshold;

  return (
    <div className="page stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div className="row"><button className="btn ghost icon" onClick={() => router.push('/petty-cash')} aria-label="Back"><Icon name="arrowLeft" /></button>
          <div><h1>{f.name}</h1><div className="muted small">Custodian {f.custodianName || '—'}{!f.active ? ' · closed' : ''}</div></div></div>
        <div className="row wrap">
          {(mgr || f.custodianId === user.id) && <>
            <button className="btn primary" onClick={() => setDialog('topup')}><Icon name="plus" /> Top up</button>
            <button className="btn" onClick={() => setDialog('adjust')}>Adjust</button>
          </>}
          {mgr && <button className="btn" onClick={() => setDialog('edit')}>Edit</button>}
        </div>
      </div>
      {low && <div className="alert error">Balance is at or below the alert level ({money(f.lowThreshold)}). Top up {money(Math.max(0, f.floatAmount - f.balance))} to restore the float.</div>}
      <div className="grid kpis">
        <Kpi label="Balance now" value={money(f.balance)} sub={`Float ${money(f.floatAmount)}`} />
        <Kpi label="Opening (period)" value={money(data.opening)} />
        <Kpi label="In (period)" value={money(inSum)} />
        <Kpi label="Out (period)" value={money(outSum)} />
      </div>
      <div className="card">
        <div className="card-head" style={{ flexWrap: 'wrap' }}>
          <h2>Ledger</h2>
          <div className="row wrap">
            <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 150, height: 36 }} aria-label="From" />
            <span className="muted">–</span>
            <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 150, height: 36 }} aria-label="To" />
            <button className="btn sm" onClick={() => downloadUrl(`/api/funds/${id}/xlsx?from=${from}&to=${to}`, 'petty-cash.xlsx').catch((e) => toast(e.message))}><Icon name="download" /> Excel</button>
          </div>
        </div>
        {data.txns.length === 0 ? <Empty icon="wallet">No movements in this period.</Empty> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Date</th><th>Type</th><th>Details</th><th className="right">In</th><th className="right">Out</th><th className="right">Balance</th></tr></thead>
              <tbody>
                <tr><td className="small">{fmtDate(from)}</td><td colSpan={4} className="muted small">Opening balance</td><td className="right num">{money(data.opening)}</td></tr>
                {data.txns.map((t) => (
                  <tr key={t.id}>
                    <td className="small" style={{ whiteSpace: 'nowrap' }}>{fmtDate(t.txnDate)}</td>
                    <td><span className={`badge ${KIND[t.kind][1]}`}>{KIND[t.kind][0]}</span></td>
                    <td className="small">{t.claimId ? <Link href={`/claims/${t.claimId}`}>{t.claimNo}</Link> : null} {t.note}<div className="tiny muted">{t.createdByName}</div></td>
                    <td className="right num" style={{ color: 'var(--green)' }}>{t.amount > 0 ? money(t.amount) : ''}</td>
                    <td className="right num" style={{ color: 'var(--red)' }}>{t.amount < 0 ? money(-t.amount) : ''}</td>
                    <td className="right num" style={{ fontWeight: 650 }}>{money(t.balance ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {(dialog === 'topup' || dialog === 'adjust') && <TxnDialog kind={dialog} fund={f} onClose={() => setDialog('')} onSaved={() => { setDialog(''); reload(); toast(dialog === 'topup' ? 'Top-up recorded' : 'Adjustment recorded'); }} />}
      {dialog === 'edit' && <FundDialog fund={f} onClose={() => setDialog('')} onSaved={() => { setDialog(''); reload(); }} />}
    </div>
  );
}

function TxnDialog({ kind, fund, onClose, onSaved }: { kind: 'topup' | 'adjust'; fund: Fund; onClose: () => void; onSaved: () => void }) {
  const { money } = useApp();
  const [amount, setAmount] = useState(kind === 'topup' && fund.floatAmount > fund.balance ? String(fund.floatAmount - fund.balance) : '');
  const [sign, setSign] = useState<1 | -1>(-1);
  const [date, setDate] = useState(today());
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const n = (Number(amount) || 0) * (kind === 'adjust' ? sign : 1);
  const save = async () => {
    setBusy(true); setErr('');
    try { await api(`funds/${fund.id}/txns`, { body: { kind, amount: n, date, note } }); onSaved(); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <Modal title={kind === 'topup' ? `Top up ${fund.name}` : `Adjust ${fund.name}`} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Close</button><button className="btn primary" disabled={busy || !n} onClick={save}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <div className="stack">
        {err && <div className="alert error">{err}</div>}
        {kind === 'adjust' && <>
          <div className="small muted">Use an adjustment when the cash count does not match the balance.</div>
          <div className="seg"><button className={sign === -1 ? 'on' : ''} onClick={() => setSign(-1)}>Cash short (−)</button><button className={sign === 1 ? 'on' : ''} onClick={() => setSign(1)}>Cash over (+)</button></div>
        </>}
        <div className="form-grid">
          <label className="field">Amount<input className="input num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} autoFocus /></label>
          <label className="field">Date<input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="field full">{kind === 'adjust' ? 'Reason' : 'Note (optional)'}<input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={kind === 'topup' ? 'e.g. Cheque 00123 from bank' : 'e.g. Monthly cash count'} /></label>
        </div>
        <div className="alert info">Balance after: {money(fund.balance + n)}</div>
      </div>
    </Modal>
  );
}
