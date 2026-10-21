'use client';
import { useEffect, useState } from 'react';
import { Icon, Loading, Modal, initials, useApp, useLoad } from '@/components/ui';
import { api, fmtDateTime, ROLE_LABEL } from '@/lib/client';
import type { PublicUser, Role, Settings } from '@/lib/types';

export default function SettingsPage() {
  const { user } = useApp();
  const admin = user.role === 'admin';
  const tabs = [...(admin ? [['general', 'General & alerts']] : []), ['users', 'People'], ['categories', 'Categories'], ...(admin ? [['log', 'Alert log']] : [])];
  const [tab, setTab] = useState(tabs[0][0]);
  return (
    <div className="page stack">
      <div className="page-head" style={{ marginBottom: 0 }}><div><h1>Settings</h1><div className="muted small">Company, people, approvers and alerts</div></div></div>
      <div className="seg">{tabs.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'general' && <General />}
      {tab === 'users' && <Users admin={admin} />}
      {tab === 'categories' && <Categories />}
      {tab === 'log' && <Log />}
    </div>
  );
}

function General() {
  const { toast } = useApp();
  const { data } = useLoad(() => api<{ settings: Settings; channels: { telegram: boolean; email: boolean; emailVia: string; appUrl: string } }>('settings'), []);
  const [s, setS] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [chats, setChats] = useState<{ id: string; name: string; type: string }[] | null>(null);
  const [testTo, setTestTo] = useState({ telegram: '', email: '' });
  useEffect(() => { if (data) setS(data.settings); }, [data]);
  if (!data || !s) return <Loading />;
  const ch = data.channels;
  const save = async () => {
    setBusy(true); setErr('');
    try { await api('settings', { method: 'PUT', body: s }); toast('Settings saved — reload to see the new name/currency everywhere'); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const test = async (channel: 'telegram' | 'email') => {
    const r = await api<{ ok: boolean; error?: string }>('settings/test', { body: { channel, target: testTo[channel] } }).catch((e) => ({ ok: false, error: e.message }));
    toast(r.ok ? 'Test sent ✓' : `Failed: ${r.error}`);
  };
  const findChats = async () => {
    const r = await api<{ ok: boolean; error: string; chats: { id: string; name: string; type: string }[] }>('settings/telegram-chats');
    if (!r.ok) toast(r.error || 'Could not read Telegram updates');
    setChats(r.chats);
  };
  const set = (p: Partial<Settings>) => setS({ ...s, ...p });
  return (
    <div className="stack">
      {err && <div className="alert error">{err}</div>}
      <div className="card card-pad form-grid">
        <label className="field">Company name<input className="input" value={s.companyName} onChange={(e) => set({ companyName: e.target.value })} /></label>
        <label className="field">Currency<input className="input" value={s.currency} onChange={(e) => set({ currency: e.target.value.toUpperCase() })} placeholder="MMK, USD, SGD…" /></label>
        <label className="field">Time zone<input className="input" value={s.timezone} onChange={(e) => set({ timezone: e.target.value })} /></label>
        <label className="field">Max file size (MB, up to 4)<input className="input num" type="number" min={1} max={4} value={s.maxAttachmentMb} onChange={(e) => set({ maxAttachmentMb: Number(e.target.value) })} /></label>
        <label className="field full">Two-level approval: claims at or above this amount also need final approval by finance/admin (0 = off)
          <input className="input num" inputMode="decimal" value={s.highValueThreshold} onChange={(e) => set({ highValueThreshold: Number(e.target.value.replace(/[^\d.]/g, '')) || 0 })} />
        </label>
      </div>

      <div className="card">
        <div className="card-head"><h2>Telegram alerts</h2><span className={`badge ${ch.telegram ? 't-green' : 't-gray'}`}>{ch.telegram ? 'Bot connected' : 'Not set up'}</span></div>
        <div className="card-pad stack">
          {!ch.telegram && <div className="alert warn">Create a bot with <b>@BotFather</b> in Telegram and add its token as <code>TELEGRAM_BOT_TOKEN</code> in Vercel → Project → Settings → Environment Variables, then redeploy.</div>}
          <div className="small muted">Each person connects their own Telegram from <b>Profile → Connect Telegram</b>. Optionally also send every alert to a group: add the bot to the group, send any message there, then press “Find chats”.</div>
          <div className="row wrap">
            <label className="field grow">Group chat ID (optional)<input className="input" value={s.telegramGroupChatId} onChange={(e) => set({ telegramGroupChatId: e.target.value.trim() })} placeholder="-1001234567890" /></label>
            <button className="btn" style={{ alignSelf: 'flex-end' }} onClick={findChats} disabled={!ch.telegram}>Find chats</button>
          </div>
          {chats && (chats.length === 0 ? <div className="small muted">No recent chats. Send a message to the bot (or in the group) and try again.</div> : (
            <div className="stack-sm">{chats.map((c) => (
              <div key={c.id} className="row small"><span className="grow">{c.name || '(no name)'} <span className="muted">· {c.type} · {c.id}</span></span><button className="btn sm" onClick={() => set({ telegramGroupChatId: c.id })}>Use</button></div>
            ))}</div>
          ))}
          <div className="row wrap"><input className="input grow" style={{ minWidth: 180 }} placeholder="Chat ID to test" value={testTo.telegram} onChange={(e) => setTestTo({ ...testTo, telegram: e.target.value })} /><button className="btn" onClick={() => test('telegram')} disabled={!ch.telegram || !testTo.telegram}><Icon name="send" /> Send test</button></div>
        </div>
      </div>

      <div className="card">
        <div className="card-head"><h2>Email alerts</h2><span className={`badge ${ch.email ? 't-green' : 't-gray'}`}>{ch.email ? `Via ${ch.emailVia}` : 'Not set up'}</span></div>
        <div className="card-pad stack">
          {!ch.email && <div className="alert warn">Add <code>RESEND_API_KEY</code> (resend.com) or SMTP settings (<code>SMTP_HOST</code>, <code>SMTP_PORT</code>, <code>SMTP_USER</code>, <code>SMTP_PASS</code>, <code>MAIL_FROM</code>) in Vercel, then redeploy.</div>}
          <label className="field">Finance team emails (comma separated) — get “ready to pay” and low petty cash alerts
            <input className="input" value={s.financeEmails} onChange={(e) => set({ financeEmails: e.target.value })} placeholder="finance@company.com, accounts@company.com" />
          </label>
          <div className="row wrap"><input className="input grow" style={{ minWidth: 180 }} placeholder="Email to test" value={testTo.email} onChange={(e) => setTestTo({ ...testTo, email: e.target.value })} /><button className="btn" onClick={() => test('email')} disabled={!ch.email || !testTo.email}><Icon name="send" /> Send test</button></div>
          <div className="tiny muted">Links in alerts open {ch.appUrl}. Set <code>APP_URL</code> to change it.</div>
        </div>
      </div>
      <div><button className="btn primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button></div>
    </div>
  );
}

function Users({ admin }: { admin: boolean }) {
  const { data, reload } = useLoad(() => api<{ users: PublicUser[] }>('users'), []);
  const [edit, setEdit] = useState<PublicUser | 'new' | null>(null);
  if (!data) return <Loading />;
  return (
    <div className="card">
      <div className="card-head"><h2>People</h2>{admin && <button className="btn primary sm" onClick={() => setEdit('new')}><Icon name="plus" /> Add person</button>}</div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Name</th><th className="hide-sm">Role</th><th className="hide-sm">Approver</th><th className="hide-sm">Alerts</th><th /></tr></thead>
          <tbody>
            {data.users.map((u) => (
              <tr key={u.id} style={{ opacity: u.active ? 1 : .5 }} className={admin ? 'click' : ''} onClick={() => admin && setEdit(u)}>
                <td><div className="row"><div className="avatar">{initials(u.name)}</div><div><div style={{ fontWeight: 600 }}>{u.name}</div><div className="tiny muted">@{u.username}{u.department ? ` · ${u.department}` : ''}<span className="show-sm"> · {ROLE_LABEL[u.role]}</span></div></div></div></td>
                <td className="hide-sm"><span className="badge t-blue">{ROLE_LABEL[u.role]}</span></td>
                <td className="hide-sm small">{u.approverName || <span className="muted">Finance/admin</span>}</td>
                <td className="hide-sm small">{[u.email && 'Email', u.telegramChatId && 'Telegram'].filter(Boolean).join(' · ') || <span className="muted">—</span>}</td>
                <td className="right">{!u.active && <span className="badge t-gray">Inactive</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && <UserDialog user={edit === 'new' ? null : edit} all={data.users} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </div>
  );
}

function UserDialog({ user, all, onClose, onSaved }: { user: PublicUser | null; all: PublicUser[]; onClose: () => void; onSaved: () => void }) {
  const { toast } = useApp();
  const [f, setF] = useState({
    username: user?.username ?? '', name: user?.name ?? '', email: user?.email ?? '', department: user?.department ?? '',
    role: (user?.role ?? 'employee') as Role, approverId: user?.approverId ?? '', telegramChatId: user?.telegramChatId ?? '', active: user?.active ?? true, password: '',
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const approvers = all.filter((u) => u.active && u.role !== 'employee' && u.id !== user?.id);
  const save = async () => {
    setBusy(true); setErr('');
    try {
      await api(user ? `users/${user.id}` : 'users', { method: user ? 'PUT' : 'POST', body: { ...f, approverId: f.approverId || null, password: f.password || undefined } });
      toast(user ? 'Saved' : `Added ${f.name}`); onSaved();
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  return (
    <Modal title={user ? `Edit ${user.name}` : 'Add person'} onClose={onClose} wide footer={<><button className="btn" onClick={onClose}>Close</button><button className="btn primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <div className="stack">
        {err && <div className="alert error">{err}</div>}
        <div className="form-grid">
          <label className="field">Full name<input className="input" value={f.name} onChange={(e) => set({ name: e.target.value })} autoFocus /></label>
          <label className="field">Username (sign-in)<input className="input" value={f.username} onChange={(e) => set({ username: e.target.value.toLowerCase().replace(/\s/g, '') })} autoCapitalize="none" /></label>
          <label className="field">Email<input className="input" type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} /></label>
          <label className="field">Department<input className="input" value={f.department} onChange={(e) => set({ department: e.target.value })} /></label>
          <label className="field">Role
            <select className="input" value={f.role} onChange={(e) => set({ role: e.target.value as Role })}>
              <option value="employee">Employee — submits claims</option><option value="approver">Approver — also approves their team</option>
              <option value="finance">Finance — approves, pays, petty cash, reports</option><option value="admin">Admin — everything + settings</option>
            </select>
          </label>
          <label className="field">Default approver
            <select className="input" value={f.approverId} onChange={(e) => set({ approverId: e.target.value })}>
              <option value="">Finance / admin team</option>{approvers.map((a) => <option key={a.id} value={a.id}>{a.name} ({ROLE_LABEL[a.role]})</option>)}
            </select>
          </label>
          <label className="field">Telegram chat ID<input className="input" value={f.telegramChatId} onChange={(e) => set({ telegramChatId: e.target.value })} placeholder="They can connect it from their profile" /></label>
          <label className="field">{user ? 'Reset password (leave blank to keep)' : 'Starting password'}<input className="input" type="text" value={f.password} onChange={(e) => set({ password: e.target.value })} autoComplete="new-password" /></label>
        </div>
        {user && <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => set({ active: e.target.checked })} /> Active (can sign in)</label>}
        {user?.lastLoginAt && <div className="tiny muted">Last sign-in {fmtDateTime(user.lastLoginAt)}</div>}
      </div>
    </Modal>
  );
}

function Categories() {
  const { money, toast } = useApp();
  const { data, setData } = useLoad(() => api<{ categories: { id: string; name: string; yearlyBudget: number | null; active: boolean }[] }>('categories?all=1'), []);
  const [name, setName] = useState('');
  if (!data) return <Loading />;
  const add = async () => {
    try { setData(await api('categories', { body: { name, yearlyBudget: null, active: true } })); setName(''); } catch (e) { toast((e as Error).message); }
  };
  const update = async (c: { id: string; name: string; yearlyBudget: number | null; active: boolean }) => {
    try { setData(await api(`categories/${c.id}`, { method: 'PUT', body: c })); toast('Saved'); } catch (e) { toast((e as Error).message); }
  };
  return (
    <div className="card">
      <div className="card-head"><h2>Expense categories</h2></div>
      <div className="card-pad row"><input className="input grow" placeholder="New category" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn primary" onClick={add} disabled={!name.trim()}><Icon name="plus" /> Add</button></div>
      <table className="table">
        <thead><tr><th>Name</th><th>Yearly budget</th><th>Active</th></tr></thead>
        <tbody>
          {data.categories.map((c) => (
            <tr key={c.id}>
              <td><input className="input" defaultValue={c.name} onBlur={(e) => e.target.value.trim() && e.target.value !== c.name && update({ ...c, name: e.target.value })} /></td>
              <td><input className="input num" inputMode="decimal" placeholder="No budget" defaultValue={c.yearlyBudget ?? ''} title={c.yearlyBudget ? money(c.yearlyBudget) : ''}
                onBlur={(e) => { const v = e.target.value ? Number(e.target.value.replace(/[^\d.]/g, '')) : null; if (v !== c.yearlyBudget) update({ ...c, yearlyBudget: v }); }} /></td>
              <td><input type="checkbox" checked={c.active} onChange={(e) => update({ ...c, active: e.target.checked })} style={{ width: 18, height: 18 }} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Log() {
  const { data } = useLoad(() => api<{ log: { id: number; channel: string; target: string; subject: string; ok: boolean; error: string; at: string }[] }>('settings/log'), []);
  if (!data) return <Loading />;
  return (
    <div className="card">
      <div className="card-head"><h2>Last 100 alerts sent</h2></div>
      {data.log.length === 0 ? <div className="card-pad muted small">No alerts sent yet.</div> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>When</th><th>Channel</th><th>To</th><th>Subject</th><th>Result</th></tr></thead>
          <tbody>{data.log.map((l) => (
            <tr key={l.id}><td className="small">{fmtDateTime(l.at)}</td><td className="small">{l.channel}</td><td className="small">{l.target}</td><td className="small">{l.subject}</td>
              <td>{l.ok ? <span className="badge t-green">Sent</span> : <span className="badge t-red" title={l.error}>Failed</span>}{!l.ok && <div className="tiny muted">{l.error.slice(0, 80)}</div>}</td></tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}
