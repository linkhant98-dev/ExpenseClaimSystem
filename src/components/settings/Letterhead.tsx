'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon, useApp } from '../ui';
import { api, downloadUrl } from '@/lib/client';
import type { Settings, SignerWho, VoucherSigner } from '@/lib/types';

const WHO: [SignerWho, string][] = [
  ['none', 'Blank (sign by hand)'], ['cashier', 'Who paid it (cashier)'], ['approver', 'First approver (2+ levels)'],
  ['final', 'Final approver'], ['level1', 'Approval level 1'], ['level2', 'Approval level 2'], ['level3', 'Approval level 3'],
  ['claimant', 'The employee (claimant)'],
];

/** Signature places on a printed form: a label and whose signature image goes there. */
function SignerList({ value, onChange, max }: { value: VoucherSigner[]; onChange: (v: VoucherSigner[]) => void; max: number }) {
  const setOne = (i: number, p: Partial<VoucherSigner>) => onChange(value.map((x, k) => (k === i ? { ...x, ...p } : x)));
  return (
    <div className="stack-sm" style={{ marginTop: 4 }}>
      {value.map((x, i) => (
        <div key={i} className="row">
          <input className="input" style={{ flex: '1 1 40%' }} value={x.label} maxLength={40} onChange={(e) => setOne(i, { label: e.target.value })} placeholder="e.g. Cashier" />
          <select className="input" style={{ flex: '1 1 50%' }} value={x.who} onChange={(e) => setOne(i, { who: e.target.value as SignerWho })} aria-label="Signature from">
            {WHO.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <button className="btn ghost icon danger" onClick={() => onChange(value.filter((_, k) => k !== i))} aria-label="Remove"><Icon name="trash" /></button>
        </div>
      ))}
      {value.length < max && <div><button className="btn sm" onClick={() => onChange([...value, { label: '', who: 'none' }])}><Icon name="plus" /> Add signature place</button></div>}
    </div>
  );
}

/** Settings → Letterhead & forms: the letterhead on printed forms and the debit voucher layout. */
export function Letterhead() {
  const { settings, toast } = useApp();
  const router = useRouter();
  const [s, setS] = useState<Settings>(settings);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [logoV, setLogoV] = useState(settings.lhLogoVersion);
  const file = useRef<HTMLInputElement>(null);
  const set = (p: Partial<Settings>) => setS((x) => ({ ...x, ...p }));
  const colour = /^#[0-9a-f]{6}$/i.test(s.lhColor) ? s.lhColor : s.primaryColor;

  const save = async () => {
    setBusy(true); setErr('');
    try {
      await api('settings', { method: 'PUT', body: {
        lhCompany: s.lhCompany, lhAddress: s.lhAddress, lhPhone: s.lhPhone, lhEmail: s.lhEmail, lhColor: s.lhColor,
        voucherTitle: s.voucherTitle, voucherSigners: s.voucherSigners.filter((x) => x.label.trim()), voucherSignatures: s.voucherSignatures, voucherQty: s.voucherQty, voucherPaper: s.voucherPaper,
        settleTitle: s.settleTitle, settleSigners: s.settleSigners.filter((x) => x.label.trim()), settlePaper: s.settlePaper,
      } });
      toast('Saved'); router.refresh(); return true;
    } catch (e) { setErr((e as Error).message); return false; } finally { setBusy(false); }
  };
  const preview = async () => { if (await save()) downloadUrl('/api/branding/voucher-preview', 'Sample voucher.pdf').catch((e) => toast(e.message)); };
  const upload = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true); setErr('');
    try { const fd = new FormData(); fd.append('file', f); const r = await api<{ settings: Settings }>('branding/letterhead-logo', { form: fd }); setLogoV(r.settings.lhLogoVersion); toast('Letterhead logo updated'); router.refresh(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const resetLogo = async () => {
    setBusy(true);
    try { await api('branding/letterhead-logo', { method: 'DELETE' }); setLogoV(0); toast('Using the app logo'); router.refresh(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="stack">
      {err && <div className="alert error">{err}</div>}

      {/* Live preview, laid out like the printed voucher */}
      <div className="card card-pad">
        <div className="voucher-preview">
          <div className="lh">
            <div className="lh-logo"><img src={`/api/branding/letterhead-logo?v=${logoV}-${settings.logoVersion}`} alt="Letterhead logo" /></div>
            <div className="lh-text">
              {s.lhCompany && <div className="lh-banner" style={{ background: colour }}>{s.lhCompany}</div>}
              {s.lhAddress.split('\n').map((l, i) => <div key={i}>{l}</div>)}
              {s.lhPhone && <div>Ph- {s.lhPhone}</div>}
              {s.lhEmail && <div>E mail: {s.lhEmail}</div>}
            </div>
          </div>
          <div className="lh-rule" />
          <div className="vp-title">{s.voucherTitle}</div>
          <div className="vp-fields"><span>No <i /></span><span>Name <i /></span><span>Date <i /></span></div>
          <table className="vp-table">
            <thead><tr><th style={{ width: '10%' }}>Sr No</th><th>Particular</th>{s.voucherQty && <th style={{ width: '14%' }}>Qty</th>}<th style={{ width: '22%' }}>Amount</th></tr></thead>
            <tbody>{[1, 2, 3].map((n) => <tr key={n}><td /><td />{s.voucherQty && <td />}<td /></tr>)}</tbody>
          </table>
          <div className="vp-total"><span>Total Amount</span><span /></div>
          <div className="vp-claimant"><span>Claimant Name: <i /></span><span>Claimant Signature: <i /></span></div>
          <div className="vp-signs">{s.voucherSigners.filter((x) => x.who !== 'claimant').map((x, i) => <span key={i}>{x.label}</span>)}</div>
        </div>
      </div>

      <div className="grid two" style={{ alignItems: 'start' }}>
        <div className="card card-pad stack">
          <h2>Letterhead</h2>
          <div className="small muted">Printed at the top of debit vouchers and claim / advance forms.</div>
          <label className="field">Company name (in the coloured banner)<input className="input" value={s.lhCompany} maxLength={120} onChange={(e) => set({ lhCompany: e.target.value })} /></label>
          <label className="field">Address (one line per row)<textarea className="input" rows={3} value={s.lhAddress} maxLength={400} onChange={(e) => set({ lhAddress: e.target.value })} /></label>
          <div className="form-grid">
            <label className="field">Phone<input className="input" value={s.lhPhone} maxLength={100} onChange={(e) => set({ lhPhone: e.target.value })} /></label>
            <label className="field">Email<input className="input" value={s.lhEmail} maxLength={150} onChange={(e) => set({ lhEmail: e.target.value })} /></label>
          </div>
          <div className="field">Banner colour
            <div className="row">
              <input type="color" value={colour} onChange={(e) => set({ lhColor: e.target.value })} style={{ width: 46, height: 42, border: 0, background: 'none', padding: 0 }} aria-label="Banner colour" />
              <input className="input num" style={{ maxWidth: 140 }} value={s.lhColor} placeholder={s.primaryColor} onChange={(e) => set({ lhColor: e.target.value.trim() })} />
              {s.lhColor && <button className="btn ghost sm" onClick={() => set({ lhColor: '' })}>Use main colour</button>}
            </div>
          </div>
          <div className="field">Letterhead logo
            <div className="logo-box" style={{ marginTop: 4 }}><img src={`/api/branding/letterhead-logo?v=${logoV}-${settings.logoVersion}`} alt="" /></div>
            <div className="tiny muted">{logoV ? 'A logo just for printed forms.' : 'Using the app logo (Settings → Branding). Upload a different one for forms, e.g. with “Consulting (Myanmar) Co., Ltd.” under it.'} PNG or JPG, up to 1 MB.</div>
            <div className="row wrap" style={{ marginTop: 6 }}>
              <button className="btn sm" onClick={() => file.current?.click()} disabled={busy}><Icon name="clip" /> Upload letterhead logo</button>
              {logoV ? <button className="btn ghost sm danger" onClick={resetLogo} disabled={busy}>Use app logo</button> : null}
              <input ref={file} type="file" accept="image/png,image/jpeg" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
            </div>
          </div>
        </div>

        <div className="card card-pad stack">
          <h2>Debit voucher</h2>
          <div className="small muted">Print one from any claim, advance or cash book line, or all of a month&apos;s vouchers from the Cash Book.</div>
          <div className="form-grid">
            <label className="field">Title<input className="input" value={s.voucherTitle} maxLength={60} onChange={(e) => set({ voucherTitle: e.target.value })} /></label>
            <label className="field">Paper
              <select className="input" value={s.voucherPaper} onChange={(e) => set({ voucherPaper: e.target.value as 'A5' | 'A4' })}>
                <option value="A5">A5 landscape (half A4)</option><option value="A4">A4 portrait</option>
              </select>
            </label>
          </div>
          <label className="row small"><input type="checkbox" checked={s.voucherQty} onChange={(e) => set({ voucherQty: e.target.checked })} style={{ width: 18, height: 18 }} /> Show the Qty column</label>
          <label className="row small"><input type="checkbox" checked={s.voucherSignatures} onChange={(e) => set({ voucherSignatures: e.target.checked })} style={{ width: 18, height: 18 }} /> Print signature images (from each person&apos;s Profile)</label>
          <div className="field">Signatures (left to right)
            <SignerList value={s.voucherSigners} onChange={(v) => set({ voucherSigners: v })} max={5} />
            <div className="tiny muted" style={{ marginTop: 6 }}><b>Claimant Name</b> and <b>Claimant Signature</b> are always printed next to the total, with the claimant&apos;s signature from their Profile.</div>
          </div>
        </div>
      </div>

      <div className="card card-pad stack">
        <h2>Advance settlement form</h2>
        <div className="small muted">Printed from a cash advance (blank rows to fill by hand until it is settled) or from the expense claim that settles it. Shows Name, Position, Claim Date, Period, each item with its Invoice No, then Expenses Incurred, Advance Amount and Deposit / Withdraw.</div>
        <div className="form-grid">
          <label className="field">Title<input className="input" value={s.settleTitle} maxLength={60} onChange={(e) => set({ settleTitle: e.target.value })} /></label>
          <label className="field">Paper
            <select className="input" value={s.settlePaper} onChange={(e) => set({ settlePaper: e.target.value as 'Letter' | 'A4' })}>
              <option value="Letter">Letter</option><option value="A4">A4</option>
            </select>
          </label>
        </div>
        <div className="field">Signatures (first three on the top row, the rest below)
          <SignerList value={s.settleSigners} onChange={(v) => set({ settleSigners: v })} max={6} />
        </div>
        <div className="tiny muted">Approval levels follow Settings → Approval workflow (e.g. level 1 the manager, level 2 the finance check, level 3 the director).</div>
      </div>

      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn" onClick={preview} disabled={busy}><Icon name="download" /> Save &amp; sample voucher (PDF)</button>
        <button className="btn primary" onClick={save} disabled={busy || !s.voucherTitle.trim()}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </div>
  );
}
