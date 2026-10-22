'use client';
import { useEffect, useMemo, useState } from 'react';
import { Icon, useApp } from './ui';
import { api, fmtDate, today } from '@/lib/client';
import { downloadReceiptsZip, listReceipts, periodRange, PERIODS, type PeriodKey, type ReceiptInfo } from '@/lib/receipts';
import type { PublicUser } from '@/lib/types';

const fmtSize = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** Settings → Download receipts: every receipt in a period, with the Excel summary, in one ZIP. */
export function ReceiptExport() {
  const { money, toast, can } = useApp();
  const [period, setPeriod] = useState<PeriodKey>('last_month');
  const [custom, setCustom] = useState(() => ({ from: today().slice(0, 8) + '01', to: today() }));
  const [basis, setBasis] = useState('spent');
  const [userId, setUserId] = useState('');
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [preview, setPreview] = useState<{ receipts: ReceiptInfo[]; total: number; claims: number } | null>(null);
  const [err, setErr] = useState('');
  const [progress, setProgress] = useState<{ msg: string; pct: number } | null>(null);

  const range = period === 'custom' ? custom : periodRange(period);
  const qs = useMemo(() => `from=${range.from}&to=${range.to}&basis=${basis}&userId=${userId}`, [range.from, range.to, basis, userId]);
  const all = can('report.view_all');

  useEffect(() => { if (all) api<{ users: PublicUser[] }>('users').then((r) => setUsers(r.users)).catch(() => {}); }, [all]);
  useEffect(() => {
    let live = true;
    setPreview(null); setErr('');
    Promise.all([listReceipts(qs), api<{ total: number; claims: number }>(`reports?${qs}`)])
      .then(([receipts, r]) => live && setPreview({ receipts, total: r.total, claims: r.claims }))
      .catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [qs]);

  const size = preview?.receipts.reduce((s, r) => s + r.size, 0) ?? 0;
  const download = async () => {
    setErr('');
    try {
      const r = await downloadReceiptsZip(qs, `expense-receipts_${range.from}_to_${range.to}.zip`, (msg, pct) => setProgress({ msg, pct }));
      toast(`Downloaded ${r.receipts} receipt(s) + Excel${r.failed ? ` (${r.failed} could not be read)` : ''}`);
    } catch (e) { setErr((e as Error).message); } finally { setTimeout(() => setProgress(null), 600); }
  };

  return (
    <div className="stack">
      <div className="card card-pad stack">
        <div>
          <div className="eyebrow">Export</div>
          <h2 style={{ marginTop: 6 }}>Download all receipts for a period</h2>
          <div className="muted small" style={{ marginTop: 4 }}>One ZIP file with an Excel summary and every receipt photo and PDF, in folders by month and claim.</div>
        </div>
        <div className="chips" role="radiogroup" aria-label="Time period">
          {PERIODS.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={period === k} className={`chip${period === k ? ' on' : ''}`} onClick={() => setPeriod(k)}>{l}</button>)}
        </div>
        <div className="form-grid">
          {period === 'custom' ? <>
            <label className="field">From<input className="input" type="date" value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} /></label>
            <label className="field">To<input className="input" type="date" value={custom.to} min={custom.from} onChange={(e) => setCustom({ ...custom, to: e.target.value })} /></label>
          </> : <div className="full small"><span className="muted">Period:</span> <b>{fmtDate(range.from)} – {fmtDate(range.to)}</b></div>}
          <label className="field">Include claims
            <select className="input" value={basis} onChange={(e) => setBasis(e.target.value)}>
              <option value="spent">Approved + paid</option><option value="paid">Paid only</option><option value="pending">Pending approval</option><option value="all">All submitted (incl. rejected)</option>
            </select>
          </label>
          {all && <label className="field">Employee
            <select className="input" value={userId} onChange={(e) => setUserId(e.target.value)}>
              <option value="">Everyone</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>}
        </div>
      </div>

      {err && <div className="alert error">{err}</div>}
      <div className="grid kpis">
        <div className="card kpi"><div className="label">Claims</div><div className="value">{preview ? preview.claims : '…'}</div></div>
        <div className="card kpi"><div className="label">Receipts</div><div className="value">{preview ? preview.receipts.length : '…'}</div><div className="sub">{preview ? fmtSize(size) : ''}</div></div>
        <div className="card kpi"><div className="label">Total amount</div><div className="value">{preview ? money(preview.total) : '…'}</div></div>
      </div>

      <div className="card card-pad stack-sm">
        {progress ? (
          <>
            <div className="row between small"><span>{progress.msg}</span><b className="num">{progress.pct}%</b></div>
            <div className="meter"><div style={{ width: `${progress.pct}%`, transition: 'width .2s' }} /></div>
          </>
        ) : (
          <div className="row between wrap">
            <div className="small muted">{preview && preview.claims === 0 ? 'No claims in this period.' : 'Large periods can take a minute — keep this page open until the download starts.'}</div>
            <button className="btn primary" onClick={download} disabled={!preview || preview.claims === 0}><Icon name="download" /> Download ZIP</button>
          </div>
        )}
      </div>
    </div>
  );
}
