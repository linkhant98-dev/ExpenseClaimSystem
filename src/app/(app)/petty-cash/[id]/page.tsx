'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { FilePicker, Thumbs, type Pending } from '@/components/Attachments';
import { CategorySelect, ProjectSelect, useLists } from '@/components/CategorySelect';
import { FundDialog } from '@/components/FundDialog';
import { Empty, Icon, Kpi, Loading, Modal, useApp, useLoad } from '@/components/ui';
import { api, downloadUrl, fmtDate, today } from '@/lib/client';
import type { Attachment, Claim, Fund } from '@/lib/types';

/* The monthly Cash Book, laid out like the company's Excel cash book:
   Date | Description of Transaction | Debit (+) | Credit (−) | Balance, with Categories of expense, Cash income and Projects. */
interface Row {
  id: string; date: string; description: string; debit: number | null; credit: number | null; balance: number;
  kind: string; claimId: string | null; claimNo: string; source: string; claimKind: string; category: string; group: string; project: string; by: string; receipts: number;
}
interface Book {
  fund: Fund; month: string; label: string; from: string; to: string; opening: number; rows: Row[]; totalDebit: number; totalCredit: number; closing: number;
  groups: { group: string; total: number; pct: number; categories: { name: string; total: number; count: number }[] }[]; categoryTotal: number;
  income: { date: string; label: string; amount: number }[]; incomeTotal: number;
  projects: { name: string; total: number; rows: { date: string; description: string; amount: number }[] }[]; canWrite: boolean;
}
type Tab = 'book' | 'cats' | 'income' | 'projects';

const thisMonth = () => today().slice(0, 7);
const shift = (m: string, by: number) => { const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + by, 1)); return d.toISOString().slice(0, 7); };

export default function CashBookPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { money, toast, can } = useApp();
  const [month, setMonth] = useState(thisMonth);
  const [tab, setTab] = useState<Tab>('book');
  const [q, setQ] = useState('');
  const { data, error, reload } = useLoad(() => api<Book>(`funds/${id}/cashbook?month=${month}`), [id, month]);
  const [dialog, setDialog] = useState<'' | 'expense' | 'topup' | 'adjust' | 'edit'>('');
  const [editing, setEditing] = useState<string | null>(null);

  if (error) return <div className="page"><div className="alert error">{error}</div></div>;
  if (!data) return <Loading />;
  const f = data.fund;
  const low = f.lowThreshold > 0 && f.balance <= f.lowThreshold;
  const rows = q ? data.rows.filter((r) => `${r.description} ${r.category} ${r.group} ${r.project} ${r.claimNo}`.toLowerCase().includes(q.toLowerCase())) : data.rows;
  const done = (msg: string) => { setDialog(''); setEditing(null); reload(); toast(msg); };

  return (
    <div className="page stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div className="row"><button className="btn ghost icon" onClick={() => router.push('/petty-cash')} aria-label="Back"><Icon name="arrowLeft" /></button>
          <div><h1>Cash Book</h1><div className="muted small">{f.name} · Custodian {f.custodianName || '—'}{!f.active ? ' · closed' : ''}</div></div></div>
        <div className="row wrap">
          {data.canWrite && f.active && <>
            <button className="btn primary" onClick={() => setDialog('expense')}><Icon name="minus" /> Record expense</button>
            <button className="btn" onClick={() => setDialog('topup')}><Icon name="plus" /> Cash income</button>
            <button className="btn" onClick={() => setDialog('adjust')}>Adjust</button>
          </>}
          {can('petty.manage') && <button className="btn ghost" onClick={() => setDialog('edit')}>Fund settings</button>}
        </div>
      </div>

      <div className="card card-pad row between wrap" style={{ gap: 10 }}>
        <div className="row">
          <button className="btn icon" onClick={() => setMonth(shift(month, -1))} aria-label="Previous month"><Icon name="chevronLeft" /></button>
          <input className="input" type="month" value={month} max={thisMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} style={{ width: 170 }} aria-label="Month" />
          <button className="btn icon" onClick={() => setMonth(shift(month, 1))} disabled={month >= thisMonth()} aria-label="Next month"><Icon name="chevronRight" /></button>
          <h2 className="hide-sm" style={{ marginLeft: 6 }}>Cash Book ({data.label})</h2>
        </div>
        <div className="row wrap">
          <button className="btn" onClick={() => downloadUrl(`/api/funds/${id}/cashbook/xlsx?month=${month}`, `${data.label} Cashbook.xlsx`).catch((e) => toast(e.message))}><Icon name="download" /> Download Cashbook (Excel)</button>
          <button className="btn" disabled={!data.rows.some((r) => r.credit && r.claimId)} onClick={() => downloadUrl(`/api/funds/${id}/cashbook/vouchers?month=${month}`, `Vouchers ${data.label}.pdf`).catch((e) => toast(e.message))}><Icon name="file" /> Print vouchers (PDF)</button>
        </div>
      </div>

      {low && <div className="alert error">Balance is at or below the alert level ({money(f.lowThreshold)}). Record cash income of {money(Math.max(0, f.floatAmount - f.balance))} to restore the float.</div>}
      <div className="grid kpis">
        <Kpi label="Opening balance" value={money(data.opening)} sub={`1 ${data.label}`} />
        <Kpi label="Debit (+) cash income" value={money(data.totalDebit)} sub={`${data.rows.filter((r) => r.debit).length} entries`} />
        <Kpi label="Credit (−) expenses" value={money(data.totalCredit)} sub={`${data.rows.filter((r) => r.credit).length} entries`} />
        <Kpi label="Closing balance" value={money(data.closing)} sub={month === thisMonth() ? `Balance now ${money(f.balance)}` : 'End of month'} />
      </div>

      <div className="seg seg-wrap" role="tablist">
        {([['book', 'Cash book'], ['cats', 'Categories of expense'], ['income', 'Cash income'], ['projects', `Projects${data.projects.length ? ` (${data.projects.length})` : ''}`]] as [Tab, string][]).map(([k, l]) =>
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>

      {tab === 'book' && (
        <div className="card">
          <div className="card-head" style={{ flexWrap: 'wrap', gap: 8 }}>
            <h2>Cash Book ({data.label})</h2>
            <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search description, category, project…" style={{ maxWidth: 280, height: 36 }} aria-label="Search" />
          </div>
          <div className="table-wrap">
            <table className="table cashbook">
              <thead><tr><th style={{ width: 40 }}>No.</th><th>Date</th><th>Description of Transaction</th><th className="right">Debit (+)</th><th className="right">Credit (−)</th><th className="right">Balance</th></tr></thead>
              <tbody>
                <tr className="opening"><td /><td className="small nowrap">{fmtDate(data.from)}</td><td style={{ fontWeight: 600 }}>Opening Balance</td><td className="right num">{money(data.opening)}</td><td /><td className="right num" style={{ fontWeight: 650 }}>{money(data.opening)}</td></tr>
                {rows.map((r) => {
                  const mine = r.source === 'cashbook' && data.canWrite;
                  return (
                    <tr key={r.id} className={mine || r.claimId ? 'click' : ''} onClick={() => mine ? setEditing(r.claimId) : r.claimId && router.push(`/claims/${r.claimId}`)}>
                      <td className="tiny muted num">{data.rows.indexOf(r) + 1}</td>
                      <td className="small nowrap">{fmtDate(r.date)}</td>
                      <td className="small">
                        <div>{r.description}{r.receipts > 0 && <span className="muted" title={`${r.receipts} receipt(s)`}> <Icon name="clip" size={13} /></span>}</div>
                        <div className="tiny muted">
                          {r.kind === 'topup' ? <span className="badge t-green">Cash income</span> : r.kind === 'adjust' ? <span className="badge t-amber">Adjustment</span> : r.kind === 'reversal' ? <span className="badge t-gray">Reversal</span> : r.kind === 'return' ? <span className="badge t-green">Advance returned</span>
                            : r.source === 'cashbook' ? null : <span className="badge t-blue">{r.claimKind === 'advance' ? 'Advance' : 'Claim'} {r.claimNo}</span>}
                          {r.group && <> {r.group}{r.category && r.category !== r.group ? ` › ${r.category}` : ''}</>}
                          {r.project && <> · <b>{r.project}</b></>}
                        </div>
                      </td>
                      <td className="right num" style={{ color: 'var(--green)' }}>{r.debit !== null ? money(r.debit) : ''}</td>
                      <td className="right num" style={{ color: 'var(--red)' }}>{r.credit !== null ? `(${money(r.credit)})` : ''}</td>
                      <td className="right num" style={{ fontWeight: 650 }}>{money(r.balance)}</td>
                    </tr>
                  );
                })}
                {rows.length === 0 && <tr><td colSpan={6}><Empty icon="wallet">{q ? 'Nothing matches the search.' : 'No entries this month yet.'}</Empty></td></tr>}
              </tbody>
              <tfoot><tr><td /><td /><td style={{ fontWeight: 700 }}>Total / Closing balance</td><td className="right num" style={{ fontWeight: 700 }}>{money(data.opening + data.totalDebit)}</td><td className="right num" style={{ fontWeight: 700 }}>({money(data.totalCredit)})</td><td className="right num" style={{ fontWeight: 750 }}>{money(data.closing)}</td></tr></tfoot>
            </table>
          </div>
          {data.canWrite && <div className="card-pad tiny muted">Tap a line you recorded to change it or add receipts. Claims paid from this cash open the claim.</div>}
        </div>
      )}

      {tab === 'cats' && (
        <div className="grid two">
          <div className="card">
            <div className="card-head"><h2>Categories of Office Expense</h2><span className="num" style={{ fontWeight: 700 }}>{money(data.categoryTotal)}</span></div>
            {data.groups.length === 0 ? <Empty>No expenses this month.</Empty> : (
              <div className="table-wrap"><table className="table">
                <thead><tr><th>Catagories</th><th className="right">Expense</th><th className="right">% Mark</th></tr></thead>
                <tbody>{data.groups.map((g) => (
                  <tr key={g.group}><td style={{ fontWeight: 600 }}>{g.group}<div className="meter" style={{ marginTop: 4 }}><div style={{ width: `${g.pct * 100}%` }} /></div></td><td className="right num">{money(g.total)}</td><td className="right num">{(g.pct * 100).toFixed(1)}%</td></tr>
                ))}</tbody>
                <tfoot><tr><td style={{ fontWeight: 700 }}>Total</td><td className="right num" style={{ fontWeight: 700 }}>{money(data.categoryTotal)}</td><td className="right num" style={{ fontWeight: 700 }}>100%</td></tr></tfoot>
              </table></div>
            )}
          </div>
          <div className="stack">
            {data.groups.map((g) => (
              <div key={g.group} className="card">
                <div className="card-head"><h2>{g.group}</h2><span className="num" style={{ fontWeight: 650 }}>{money(g.total)}</span></div>
                <table className="table"><tbody>{g.categories.map((c) => (
                  <tr key={c.name}><td>{c.name}</td><td className="tiny muted">{c.count ? `${c.count} item(s)` : ''}</td><td className="right num">{money(c.total)}</td></tr>
                ))}</tbody></table>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'income' && (
        <div className="card" style={{ maxWidth: 640 }}>
          <div className="card-head"><h2>Cash income ({data.label})</h2>{data.canWrite && f.active && <button className="btn sm" onClick={() => setDialog('topup')}><Icon name="plus" /> Cash income</button>}</div>
          <table className="table">
            <thead><tr><th style={{ width: 50 }}>No.</th><th>Date</th><th className="right">Cash Income</th></tr></thead>
            <tbody>{data.income.map((x, i) => (
              <tr key={i}><td className="muted num">{i + 1}</td><td className="small">{i === 0 ? <>{fmtDate(x.date)} <span className="muted">(Opening balance)</span></> : <>{fmtDate(x.date)} <span className="muted">{x.label.replace(/^Cash Income( – )?/, '')}</span></>}</td><td className="right num">{money(x.amount)}</td></tr>
            ))}</tbody>
            <tfoot><tr><td /><td style={{ fontWeight: 700 }}>Total</td><td className="right num" style={{ fontWeight: 700 }}>{money(data.incomeTotal)}</td></tr></tfoot>
          </table>
        </div>
      )}

      {tab === 'projects' && (data.projects.length === 0
        ? <div className="card"><Empty icon="folder">No project expenses this month. Pick a project when recording an expense (e.g. MPT Project) and it gets its own list here and its own sheet in the Excel.</Empty></div>
        : <div className="grid two">{data.projects.map((p) => (
          <div key={p.name} className="card">
            <div className="card-head"><h2>{p.name}</h2><span className="num" style={{ fontWeight: 700 }}>{money(p.total)}</span></div>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Date</th><th>Description of Transaction</th><th className="right">Total</th></tr></thead>
              <tbody>{p.rows.map((r, i) => <tr key={i}><td className="small nowrap">{fmtDate(r.date)}</td><td className="small">{r.description}</td><td className="right num">{money(r.amount)}</td></tr>)}</tbody>
            </table></div>
          </div>
        ))}</div>)}

      {(dialog === 'expense' || editing) && <ExpenseDialog fund={f} claimId={editing} onClose={() => { setDialog(''); setEditing(null); }} onSaved={done} />}
      {(dialog === 'topup' || dialog === 'adjust') && <TxnDialog kind={dialog} fund={f} onClose={() => setDialog('')} onSaved={() => done(dialog === 'topup' ? 'Cash income recorded' : 'Adjustment recorded')} />}
      {dialog === 'edit' && <FundDialog fund={f} onClose={() => setDialog('')} onSaved={() => { setDialog(''); reload(); }} />}
    </div>
  );
}

/** Record (or change) an expense paid straight from the cash: one line of the cash book, with its receipt photos. */
function ExpenseDialog({ fund, claimId, onClose, onSaved }: { fund: Fund; claimId: string | null; onClose: () => void; onSaved: (msg: string) => void }) {
  const { money, settings } = useApp();
  const { cats, projects } = useLists();
  const [date, setDate] = useState(today());
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [amount, setAmount] = useState('');
  const [orig, setOrig] = useState(0);
  const [saved, setSaved] = useState<Attachment[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const { data: loaded } = useLoad(async () => {
    if (!claimId) return true;
    const r = await api<{ claim: Claim }>(`claims/${claimId}`);
    const c = r.claim, i = c.items?.[0];
    setDate(i?.expenseDate ?? today()); setDescription(c.title); setCategoryId(i?.categoryId ?? ''); setProjectId(i?.projectId ?? '');
    setAmount(String(c.total)); setOrig(c.total); setSaved(c.attachments ?? []);
    return true;
  }, [claimId]);
  const n = Math.round((Number(amount) || 0) * 100) / 100;
  const after = fund.balance - n + orig;

  const save = async () => {
    if (!description.trim()) return setErr('Write what the money was for, e.g. "Taxi charges (Office to MPT)".');
    if (!(n > 0)) return setErr('Enter the amount paid.');
    setBusy('save'); setErr('');
    try {
      const body = { date, description, categoryId: categoryId || null, projectId: projectId || null, amount: n };
      const id = claimId ?? (await api<{ id: string }>(`funds/${fund.id}/cashbook`, { body })).id;
      if (claimId) await api(`cashbook/${claimId}`, { method: 'PUT', body });
      for (const p of pending) { const fd = new FormData(); fd.append('file', p.file); await api(`claims/${id}/attachments`, { form: fd }); }
      onSaved(claimId ? 'Cash book line changed' : 'Expense recorded in the cash book');
    } catch (e) { setErr((e as Error).message); setBusy(''); }
  };
  const remove = async () => {
    if (!claimId || !confirm('Delete this line from the cash book? The money goes back into the balance.')) return;
    setBusy('delete');
    try { await api(`cashbook/${claimId}`, { method: 'DELETE' }); onSaved('Line deleted'); } catch (e) { setErr((e as Error).message); setBusy(''); }
  };
  const removeSaved = async (a: Attachment) => {
    if (!confirm(`Remove ${a.filename}?`)) return;
    try { await api(`attachments/${a.id}`, { method: 'DELETE' }); setSaved((s) => s.filter((x) => x.id !== a.id)); } catch (e) { setErr((e as Error).message); }
  };

  return (
    <Modal title={claimId ? 'Cash book line' : 'Record expense (Credit −)'} onClose={onClose} wide
      footer={<>
        {claimId && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={remove} disabled={!!busy}><Icon name="trash" /> Delete</button>}
        {claimId && <button className="btn" onClick={() => downloadUrl(`/api/claims/${claimId}/voucher`, 'Voucher.pdf').catch((e) => setErr(e.message))}><Icon name="file" /> Voucher</button>}
        <button className="btn" onClick={onClose}>Close</button>
        <button className="btn primary" disabled={!!busy || !loaded} onClick={save}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
      </>}>
      {!loaded ? <Loading /> : (
        <div className="stack">
          {err && <div className="alert error">{err}</div>}
          <div className="form-grid">
            <label className="field">Date<input className="input" type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} /></label>
            <label className="field">Amount ({settings.currency})<input className="input num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} placeholder="0" autoFocus={!claimId} /></label>
            <label className="field full">Description of Transaction<input className="input" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} placeholder="e.g. Taxi charges (Office to MPT), Coffee mix for office" /></label>
            <label className="field">Category<CategorySelect cats={cats} value={categoryId} onChange={setCategoryId} /></label>
            <label className="field">Project (optional)<ProjectSelect projects={projects} value={projectId} onChange={setProjectId} /></label>
          </div>
          <div className="stack-sm">
            <div className="small" style={{ fontWeight: 600 }}>Receipt / voucher photo</div>
            <Thumbs saved={saved} pending={pending} onRemove={removeSaved} onRemovePending={(p) => setPending((x) => x.filter((y) => y.key !== p.key))} />
            <FilePicker onFiles={(files) => setPending((p) => [...p, ...files.map((file) => ({ key: Math.random().toString(36).slice(2), file, url: URL.createObjectURL(file) }))])} />
          </div>
          <div className={`alert ${after < 0 ? 'error' : 'info'}`}>Balance after: {money(after)}{after < 0 ? ' — not enough cash. Record the cash income first.' : ''}</div>
        </div>
      )}
    </Modal>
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
    <Modal title={kind === 'topup' ? 'Cash income (Debit +)' : `Adjust ${fund.name}`} onClose={onClose}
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
          <label className="field full">{kind === 'adjust' ? 'Reason' : 'From (optional)'}<input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={kind === 'topup' ? 'e.g. Cheque 00123 from bank' : 'e.g. Monthly cash count'} /></label>
        </div>
        <div className="alert info">Balance after: {money(fund.balance + n)}</div>
      </div>
    </Modal>
  );
}
