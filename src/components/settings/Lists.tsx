'use client';
import { useState } from 'react';
import { Icon, Loading, useApp, useLoad } from '../ui';
import { api } from '@/lib/client';
import { counterScope, formatClaimNo } from '@/lib/claimno';

interface Dept { id: string; name: string; active: boolean; people: number }
interface Method { key: string; name: string; kind: 'petty_cash' | 'other'; refLabel: string; active: boolean }

/** Settings → Lists: departments, payment methods and the claim number format. */
export function Lists() {
  const { can } = useApp();
  return (
    <div className="stack">
      {can('settings.manage') && <ClaimNumbers />}
      <div className="grid halves" style={{ alignItems: 'start' }}>
        {can('user.manage') && <Departments />}
        {can('settings.manage') && <PayMethods />}
      </div>
    </div>
  );
}

/** Voucher numbers for expense claims and cash advances, e.g. EC-2026-11-001 / CA-2026-11-001 (restarting each month). */
function ClaimNumbers() {
  return (
    <div className="grid halves" style={{ alignItems: 'start' }}>
      <NumberFormat kind="claim" />
      <NumberFormat kind="advance" />
    </div>
  );
}

function NumberFormat({ kind }: { kind: 'claim' | 'advance' }) {
  const { settings, toast } = useApp();
  const key = kind === 'claim' ? 'claimNoFormat' : 'advanceNoFormat';
  const p = kind === 'claim' ? 'EC' : 'CA';
  const [saved, setSaved] = useState(settings[key]);
  const [fmt, setFmt] = useState(settings[key]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const ok = /\{SEQ[3-8]\}/.test(fmt) && /^[A-Za-z0-9{}\-_/.]+$/.test(fmt);
  const now = new Date(), scope = counterScope(fmt, now);
  const save = async () => {
    setBusy(true); setErr('');
    try { await api('settings', { method: 'PUT', body: { [key]: fmt } }); setSaved(fmt); toast(`${kind === 'claim' ? 'Expense claim' : 'Cash advance'} number format saved`); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="card">
      <div className="card-head"><h2>{kind === 'claim' ? 'Expense claim numbers' : 'Cash advance numbers'}</h2></div>
      <div className="card-pad stack-sm">
        {err && <div className="alert error">{err}</div>}
        <div className="chips">
          {[`${p}-{YYYY}-{MM}-{SEQ3}`, `${p}-{YYYY}-{SEQ5}`, `${p}/{YY}{MM}/{SEQ4}`, `SF-${p}-{SEQ6}`].map((x) => <button key={x} className={`chip${fmt === x ? ' on' : ''}`} onClick={() => setFmt(x)}>{x}</button>)}
        </div>
        <div className="row wrap">
          <input className="input num grow" style={{ minWidth: 200 }} value={fmt} onChange={(e) => setFmt(e.target.value.replace(/\s/g, ''))} aria-label={`${kind} number format`} />
          <button className="btn primary" onClick={save} disabled={busy || !ok || fmt === saved}>Save</button>
        </div>
        <div className="small">{ok ? <>Next ones look like <b className="num">{formatClaimNo(fmt, now, 1)}</b>, <b className="num">{formatClaimNo(fmt, now, 2)}</b>…
          {' '}Numbering restarts {scope === 'all' ? 'never' : scope.length > 4 ? 'every month' : 'every year'}.</> : <span style={{ color: 'var(--red)' }}>Include a sequence like {'{SEQ3}'} (3–8 digits). Letters, numbers, - _ / . only.</span>}</div>
        <div className="tiny muted">Tokens: {'{YYYY}'} year · {'{YY}'} 2-digit year · {'{MM}'} month · {'{SEQ3}'} running number with 3 digits. Existing ones keep their numbers.</div>
      </div>
    </div>
  );
}

function Departments() {
  const { toast } = useApp();
  const { data, setData } = useLoad(() => api<{ departments: Dept[] }>('lists/departments?all=1'), []);
  const [name, setName] = useState('');
  if (!data) return <Loading />;
  const add = async () => { try { setData(await api('lists/departments', { body: { name, active: true } })); setName(''); } catch (e) { toast((e as Error).message); } };
  const upd = async (d: Dept) => { try { setData(await api(`lists/departments/${d.id}`, { method: 'PUT', body: { name: d.name, active: d.active } })); toast('Saved'); } catch (e) { toast((e as Error).message); } };
  return (
    <div className="card">
      <div className="card-head"><h2>Departments</h2></div>
      <div className="card-pad row"><input className="input grow" placeholder="New department" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && add()} /><button className="btn primary" onClick={add} disabled={!name.trim()}><Icon name="plus" /> Add</button></div>
      <table className="table">
        <thead><tr><th>Name</th><th className="right">People</th><th>Active</th></tr></thead>
        <tbody>
          {data.departments.length === 0 && <tr><td colSpan={3} className="muted small">No departments yet.</td></tr>}
          {data.departments.map((d) => (
            <tr key={d.id}>
              <td><input className="input" defaultValue={d.name} onBlur={(e) => e.target.value.trim() && e.target.value !== d.name && upd({ ...d, name: e.target.value.trim() })} /></td>
              <td className="right num">{d.people}</td>
              <td><input type="checkbox" checked={d.active} onChange={(e) => upd({ ...d, active: e.target.checked })} style={{ width: 18, height: 18 }} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="card-pad tiny muted">Renaming a department also updates everyone in it.</div>
    </div>
  );
}

function PayMethods() {
  const { toast } = useApp();
  const { data, setData } = useLoad(() => api<{ methods: Method[] }>('lists/payment-methods?all=1'), []);
  const [name, setName] = useState('');
  if (!data) return <Loading />;
  const add = async () => { try { setData(await api('lists/payment-methods', { body: { name, refLabel: 'Reference', active: true } })); setName(''); } catch (e) { toast((e as Error).message); } };
  const upd = async (m: Method) => { try { setData(await api(`lists/payment-methods/${m.key}`, { method: 'PUT', body: { name: m.name, refLabel: m.refLabel, active: m.active } })); toast('Saved'); } catch (e) { toast((e as Error).message); } };
  return (
    <div className="card">
      <div className="card-head"><h2>Payment methods</h2></div>
      <div className="card-pad row"><input className="input grow" placeholder="e.g. KBZPay, Wave Money, Cheque" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && add()} /><button className="btn primary" onClick={add} disabled={!name.trim()}><Icon name="plus" /> Add</button></div>
      <table className="table">
        <thead><tr><th>Name</th><th>Reference label</th><th>Active</th></tr></thead>
        <tbody>
          {data.methods.map((m) => (
            <tr key={m.key}>
              <td><input className="input" defaultValue={m.name} onBlur={(e) => e.target.value.trim() && e.target.value !== m.name && upd({ ...m, name: e.target.value.trim() })} />{m.kind === 'petty_cash' && <div className="tiny muted" style={{ marginTop: 4 }}>Takes money from a petty cash fund</div>}</td>
              <td><input className="input" defaultValue={m.refLabel} onBlur={(e) => e.target.value !== m.refLabel && upd({ ...m, refLabel: e.target.value })} /></td>
              <td><input type="checkbox" checked={m.active} onChange={(e) => upd({ ...m, active: e.target.checked })} style={{ width: 18, height: 18 }} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
