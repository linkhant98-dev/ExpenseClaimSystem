'use client';
import { useEffect, useState } from 'react';
import { Modal } from './ui';
import { api } from '@/lib/client';
import type { Fund } from '@/lib/types';

export function FundDialog({ fund, onClose, onSaved }: { fund?: Fund; onClose: () => void; onSaved: (f: Fund) => void }) {
  const [name, setName] = useState(fund?.name ?? '');
  const [custodianId, setCustodian] = useState(fund?.custodianId ?? '');
  const [floatAmount, setFloat] = useState(String(fund?.floatAmount ?? ''));
  const [lowThreshold, setLow] = useState(String(fund?.lowThreshold ?? ''));
  const [opening, setOpening] = useState('');
  const [active, setActive] = useState(fund?.active ?? true);
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<{ users: { id: string; name: string; active: boolean }[] }>('users').then((r) => setPeople(r.users.filter((u) => u.active))).catch(() => {}); }, []);
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const body = { name, custodianId: custodianId || null, floatAmount: Number(floatAmount) || 0, lowThreshold: Number(lowThreshold) || 0, active, ...(fund ? {} : { openingBalance: Number(opening) || 0 }) };
      const r = await api<{ fund: Fund }>(fund ? `funds/${fund.id}` : 'funds', { method: fund ? 'PUT' : 'POST', body });
      onSaved(r.fund);
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <Modal title={fund ? 'Edit fund' : 'New petty cash fund'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Close</button><button className="btn primary" onClick={save} disabled={busy || !name.trim()}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <div className="stack">
        {err && <div className="alert error">{err}</div>}
        <label className="field">Fund name<input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Head office petty cash" autoFocus /></label>
        <label className="field">Custodian (keeps the cash)
          <select className="input" value={custodianId} onChange={(e) => setCustodian(e.target.value)}>
            <option value="">— none —</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <div className="form-grid">
          <label className="field">Float (target balance)<input className="input num" inputMode="decimal" value={floatAmount} onChange={(e) => setFloat(e.target.value.replace(/[^\d.]/g, ''))} /></label>
          <label className="field">Alert when balance ≤<input className="input num" inputMode="decimal" value={lowThreshold} onChange={(e) => setLow(e.target.value.replace(/[^\d.]/g, ''))} /></label>
          {!fund && <label className="field full">Opening cash in hand<input className="input num" inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value.replace(/[^\d.]/g, ''))} placeholder="0" /></label>}
        </div>
        {fund && <label className="check"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active</label>}
      </div>
    </Modal>
  );
}
