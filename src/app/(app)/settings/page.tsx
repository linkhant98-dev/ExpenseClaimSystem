'use client';
import { useEffect, useState } from 'react';
import { Icon, Loading, Modal, initials, useApp, useLoad } from '@/components/ui';
import { api, fmtDateTime } from '@/lib/client';
import { ReceiptExport } from '@/components/ReceiptExport';
import { Integrations } from '@/components/settings/Integrations';
import { Branding } from '@/components/settings/Branding';
import { Letterhead } from '@/components/settings/Letterhead';
import { Lists } from '@/components/settings/Lists';
import { Workflow } from '@/components/settings/Workflow';
import { DemoData } from '@/components/settings/DemoData';
import type { PublicUser, Role, Settings } from '@/lib/types';
import { PERMISSIONS, type Perm, type RoleDef } from '@/lib/perms';

const PERM_LABEL: Record<string, string> = Object.fromEntries(PERMISSIONS.map((p) => [p.key, p.label]));

type PermInfo = { key: Perm; group: string; label: string; hint?: string };
const loadRoles = () => api<{ roles: RoleDef[]; permissions: PermInfo[] }>('roles');

export default function SettingsPage() {
  const { can } = useApp();
  const tabs = [
    ...(can('settings.manage') ? [['general', 'General & alerts'], ['branding', 'Branding'], ['letterhead', 'Letterhead & forms'], ['integrations', 'Integrations'], ['workflow', 'Approval workflow']] : []),
    ...(can('user.manage') ? [['users', 'People']] : []),
    ...(can('role.manage') ? [['roles', 'Roles & permissions']] : []),
    ...(can('settings.manage') || can('user.manage') ? [['lists', 'Lists']] : []),
    ...(can('category.manage') ? [['categories', 'Categories']] : []),
    ...(can('report.view_all') ? [['receipts', 'Download receipts']] : []),
    ...(can('settings.manage') ? [['log', 'Alert log'], ['demo', 'Demo data']] : []),
  ];
  // Remember the tab in the address (#workflow), so a reload or a shared link opens it again.
  const [tab, setTabState] = useState(tabs[0]?.[0] ?? '');
  useEffect(() => { const h = window.location.hash.slice(1); if (tabs.some(([k]) => k === h)) setTabState(h); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const setTab = (k: string) => { setTabState(k); history.replaceState(null, '', `#${k}`); };
  return (
    <div className="page stack">
      <div className="page-head" style={{ marginBottom: 0 }}><div><h1>Settings</h1><div className="muted small">Company, branding, integrations, people, approval workflow and lists</div></div></div>
      {tabs.length === 0 && <div className="alert warn">Your role has no settings permissions.</div>}
      <div className="seg seg-wrap">{tabs.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'general' && <General />}
      {tab === 'branding' && <Branding />}
      {tab === 'letterhead' && <Letterhead />}
      {tab === 'integrations' && <Integrations />}
      {tab === 'workflow' && <Workflow />}
      {tab === 'lists' && <Lists />}
      {tab === 'users' && <Users />}
      {tab === 'roles' && <Roles />}
      {tab === 'categories' && <Categories />}
      {tab === 'receipts' && <ReceiptExport />}
      {tab === 'log' && <Log />}
      {tab === 'demo' && <DemoData />}
    </div>
  );
}

function General() {
  const { toast } = useApp();
  const { data } = useLoad(() => api<{ settings: Settings; channels: { telegram: boolean; email: boolean; emailVia: string; appUrl: string; apns: boolean; fcm: boolean } }>('settings'), []);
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
        <label className="field">Support email (shown on the Privacy, Support and Account deletion pages)<input className="input" type="email" value={s.supportEmail} onChange={(e) => set({ supportEmail: e.target.value })} placeholder="it-support@sunfix.com" /></label>
        <label className="field">Max file size (MB, up to 4)<input className="input num" type="number" min={1} max={4} value={s.maxAttachmentMb} onChange={(e) => set({ maxAttachmentMb: Number(e.target.value) })} /></label>
      </div>

      <div className="card">
        <div className="card-head"><h2>Telegram alerts</h2><span className={`badge ${ch.telegram ? 't-green' : 't-gray'}`}>{ch.telegram ? 'Bot connected' : 'Not set up'}</span></div>
        <div className="card-pad stack">
          {!ch.telegram && <div className="alert warn">Create a bot with <b>@BotFather</b> in Telegram and add its token as <code>TELEGRAM_BOT_TOKEN</code> in <a href="#integrations" onClick={() => location.reload()}>Settings → Integrations</a> (or in Vercel).</div>}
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
          {!ch.email && <div className="alert warn">Add a Resend API key or SMTP server in <a href="#integrations" onClick={() => location.reload()}>Settings → Integrations</a>.</div>}
          <label className="field">Finance team emails (comma separated) — get “ready to pay” and low petty cash alerts
            <input className="input" value={s.financeEmails} onChange={(e) => set({ financeEmails: e.target.value })} placeholder="finance@company.com, accounts@company.com" />
          </label>
          <div className="row wrap"><input className="input grow" style={{ minWidth: 180 }} placeholder="Email to test" value={testTo.email} onChange={(e) => setTestTo({ ...testTo, email: e.target.value })} /><button className="btn" onClick={() => test('email')} disabled={!ch.email || !testTo.email}><Icon name="send" /> Send test</button></div>
          <div className="tiny muted">Links in alerts open {ch.appUrl}. Change it in Settings → Integrations.</div>
        </div>
      </div>

      <div className="card">
        <div className="card-head"><h2>Phone notifications</h2><span className={`badge ${ch.apns || ch.fcm ? 't-green' : 't-gray'}`}>{ch.apns && ch.fcm ? 'iPhone + Android' : ch.apns ? 'iPhone only' : ch.fcm ? 'Android only' : 'Not set up'}</span></div>
        <div className="card-pad stack-sm small">
          <div className="muted">Everyone using the iPhone or Android app gets the same alerts as Telegram/email as phone notifications (each person can turn them off in Profile).</div>
          <div><span className={`badge ${ch.apns ? 't-green' : 't-gray'}`}>iPhone {ch.apns ? 'ready' : 'off'}</span> {!ch.apns && <span className="muted">Add the APNs key in Settings → Integrations.</span>}</div>
          <div><span className={`badge ${ch.fcm ? 't-green' : 't-gray'}`}>Android {ch.fcm ? 'ready' : 'off'}</span> {!ch.fcm && <span className="muted">Add the Firebase service account in Settings → Integrations.</span>}</div>
          <div className="tiny muted">The Alert log shows each phone notification sent and any error.</div>
        </div>
      </div>
      <div><button className="btn primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button></div>
    </div>
  );
}

function Users() {
  const { data, reload } = useLoad(() => api<{ users: PublicUser[] }>('users'), []);
  const { data: rd } = useLoad(loadRoles, []);
  const [edit, setEdit] = useState<PublicUser | 'new' | null>(null);
  if (!data) return <Loading />;
  return (
    <div className="card">
      <div className="card-head"><h2>People</h2><button className="btn primary sm" onClick={() => setEdit('new')}><Icon name="plus" /> Add person</button></div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Name</th><th className="hide-sm">Role</th><th className="hide-sm">Approver</th><th className="hide-sm">Alerts</th><th className="hide-sm">Signature</th><th /></tr></thead>
          <tbody>
            {data.users.map((u) => (
              <tr key={u.id} style={{ opacity: u.active ? 1 : .5 }} className="click" onClick={() => setEdit(u)}>
                <td><div className="row"><div className="avatar">{initials(u.name)}</div><div><div style={{ fontWeight: 600 }}>{u.name}</div><div className="tiny muted">@{u.username}{u.position ? ` · ${u.position}` : ''}{u.department ? ` · ${u.department}` : ''}<span className="show-sm"> · {u.roleName}</span></div></div></div></td>
                <td className="hide-sm"><span className="badge t-blue">{u.roleName}</span></td>
                <td className="hide-sm small">{u.approverName || <span className="muted">Approval team</span>}</td>
                <td className="hide-sm small">{[u.email && 'Email', u.telegramChatId && 'Telegram'].filter(Boolean).join(' · ') || <span className="muted">—</span>}</td>
                <td className="hide-sm small">{u.hasSignature ? <span className="badge t-green">Yes</span> : <span className="muted">—</span>}</td>
                <td className="right">{!u.active && <span className="badge t-gray">Inactive</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && <UserDialog user={edit === 'new' ? null : edit} all={data.users} roles={rd?.roles ?? []} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </div>
  );
}

function UserDialog({ user, all, roles, onClose, onSaved }: { user: PublicUser | null; all: PublicUser[]; roles: RoleDef[]; onClose: () => void; onSaved: () => void }) {
  const { toast } = useApp();
  const [f, setF] = useState({
    username: user?.username ?? '', name: user?.name ?? '', email: user?.email ?? '', department: user?.department ?? '', position: user?.position ?? '',
    role: (user?.role ?? 'employee') as Role, approverId: user?.approverId ?? '', telegramChatId: user?.telegramChatId ?? '', active: user?.active ?? true, password: '',
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const approvers = all.filter((u) => u.active && u.permissions.includes('claim.approve') && u.id !== user?.id);
  const [depts, setDepts] = useState<{ id: string; name: string; active: boolean }[]>([]);
  useEffect(() => { api<{ departments: { id: string; name: string; active: boolean }[] }>('lists/departments?all=1').then((r) => setDepts(r.departments)).catch(() => {}); }, []);
  const picked = roles.find((r) => r.key === f.role);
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
          <label className="field">Department
            <select className="input" value={f.department} onChange={(e) => set({ department: e.target.value })}>
              <option value="">—</option>
              {depts.filter((d) => d.active || d.name === f.department).map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
              {f.department && !depts.some((d) => d.name === f.department) && <option value={f.department}>{f.department}</option>}
            </select>
          </label>
          <label className="field">Position<input className="input" value={f.position} maxLength={100} onChange={(e) => set({ position: e.target.value })} placeholder="e.g. Site Engineer" /></label>
          <label className="field">Role
            <select className="input" value={f.role} onChange={(e) => set({ role: e.target.value as Role })}>
              {roles.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
              {!roles.some((r) => r.key === f.role) && <option value={f.role}>{f.role}</option>}
            </select>
            {picked && <span className="tiny muted" style={{ fontWeight: 400 }}>{picked.description || `${picked.permissions.length} permission(s)`}</span>}
          </label>
          <label className="field">Default approver
            <select className="input" value={f.approverId} onChange={(e) => set({ approverId: e.target.value })}>
              <option value="">Finance / admin team</option>{approvers.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.roleName})</option>)}
            </select>
          </label>
          <label className="field">Telegram chat ID<input className="input" value={f.telegramChatId} onChange={(e) => set({ telegramChatId: e.target.value })} placeholder="They can connect it from their profile" /></label>
          <label className="field">{user ? 'Reset password (leave blank to keep)' : 'Starting password'}<input className="input" type="text" value={f.password} onChange={(e) => set({ password: e.target.value })} autoComplete="new-password" /></label>
        </div>
        {picked && (
          <div className="stack-sm">
            <div className="tiny muted" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em' }}>What “{picked.name}” can do</div>
            <div className="row wrap" style={{ gap: 4 }}>
              {picked.key === 'admin' ? <span className="badge t-green">Everything</span>
                : picked.permissions.length === 0 ? <span className="small muted">Nothing yet. Edit the role in Roles &amp; permissions.</span>
                : picked.permissions.map((p) => <span key={p} className="badge t-blue" style={{ fontWeight: 550 }}>{PERM_LABEL[p] ?? p}</span>)}
            </div>
            <div className="tiny muted">To change this, edit the role in <b>Settings → Roles &amp; permissions</b> (it changes everyone with that role).</div>
          </div>
        )}
        {user && <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => set({ active: e.target.checked })} /> Active (can sign in)</label>}
        {user?.lastLoginAt && <div className="tiny muted">Last sign-in {fmtDateTime(user.lastLoginAt)}</div>}
      </div>
    </Modal>
  );
}

function Roles() {
  const { toast } = useApp();
  const { data, setData } = useLoad(loadRoles, []);
  const [edit, setEdit] = useState<RoleDef | 'new' | null>(null);
  if (!data) return <Loading />;
  const perms = data.permissions;
  return (
    <div className="stack">
      <div className="card">
        <div className="card-head"><h2>Roles</h2><button className="btn primary sm" onClick={() => setEdit('new')}><Icon name="plus" /> New role</button></div>
        {data.roles.map((r) => (
          <div key={r.key} className="list-item click" style={{ cursor: 'pointer' }} onClick={() => setEdit(r)}>
            <div className="avatar"><Icon name="user" size={18} /></div>
            <div className="grow">
              <div className="row" style={{ gap: 8 }}><b>{r.name}</b>{r.system && <span className="badge t-gray">Built-in</span>}</div>
              <div className="tiny muted">{r.description || '—'}</div>
              <div className="row wrap" style={{ gap: 4, marginTop: 6 }}>
                {r.key === 'admin' ? <span className="badge t-green">All permissions</span>
                  : r.permissions.length === 0 ? <span className="tiny muted">No permissions</span>
                  : r.permissions.map((p) => <span key={p} className="badge t-blue" style={{ fontWeight: 550 }}>{perms.find((x) => x.key === p)?.label ?? p}</span>)}
              </div>
            </div>
            <div className="right small muted" style={{ whiteSpace: 'nowrap' }}>{r.users} {r.users === 1 ? 'person' : 'people'}</div>
          </div>
        ))}
      </div>
      <PermissionMatrix roles={data.roles} perms={perms} />
      {edit && <RoleDialog role={edit === 'new' ? null : edit} perms={perms} onClose={() => setEdit(null)}
        onSaved={(roles, msg) => { setData({ ...data, roles }); setEdit(null); toast(msg); }} />}
    </div>
  );
}

/** Who can do what, at a glance. */
function PermissionMatrix({ roles, perms }: { roles: RoleDef[]; perms: PermInfo[] }) {
  return (
    <div className="card">
      <div className="card-head"><h2>Permission overview</h2></div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Permission</th>{roles.map((r) => <th key={r.key} style={{ textAlign: 'center' }}>{r.name}</th>)}</tr></thead>
          <tbody>
            {perms.map((p, i) => (
              <tr key={p.key}>
                <td className="small">{(i === 0 || perms[i - 1].group !== p.group) && <div className="tiny muted" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em' }}>{p.group}</div>}{p.label}</td>
                {roles.map((r) => <td key={r.key} style={{ textAlign: 'center', color: r.permissions.includes(p.key) ? 'var(--green)' : 'var(--faint)' }}>{r.permissions.includes(p.key) ? <Icon name="check" size={18} /> : '—'}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function RoleDialog({ role, perms, onClose, onSaved }: { role: RoleDef | null; perms: PermInfo[]; onClose: () => void; onSaved: (roles: RoleDef[], msg: string) => void }) {
  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [sel, setSel] = useState<Set<string>>(new Set(role?.permissions ?? ['claim.create']));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = role?.key === 'admin';
  const groups = [...new Set(perms.map((p) => p.group))];
  const toggle = (k: string) => { const n = new Set(sel); if (n.has(k)) n.delete(k); else n.add(k); setSel(n); };
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const body = { name, description, permissions: [...sel] };
      const r = await api<{ roles: RoleDef[] }>(role ? `roles/${role.key}` : 'roles', { method: role ? 'PUT' : 'POST', body });
      onSaved(r.roles, role ? 'Role saved' : `Role "${name}" created`);
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  const remove = async () => {
    if (!role || !confirm(`Delete the role "${role.name}"?`)) return;
    setBusy(true); setErr('');
    try { const r = await api<{ roles: RoleDef[] }>(`roles/${role.key}`, { method: 'DELETE' }); onSaved(r.roles, 'Role deleted'); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <Modal title={role ? `Edit role: ${role.name}` : 'New role'} onClose={onClose} wide footer={<>
      {role && !role.system && <button className="btn danger" onClick={remove} disabled={busy} style={{ marginRight: 'auto' }}><Icon name="trash" /> Delete</button>}
      <button className="btn" onClick={onClose}>Close</button>
      <button className="btn primary" onClick={save} disabled={busy || !name.trim()}>{busy ? 'Saving…' : 'Save'}</button>
    </>}>
      <div className="stack">
        {err && <div className="alert error">{err}</div>}
        <div className="form-grid">
          <label className="field">Role name<input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Department Head, Cashier" autoFocus /></label>
          <label className="field">Description<input className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What this role is for" /></label>
        </div>
        {locked && <div className="alert info">Admin always has every permission, so nobody can be locked out.</div>}
        {groups.map((g) => (
          <div key={g} className="stack-sm">
            <div className="tiny muted" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em' }}>{g}</div>
            {perms.filter((p) => p.group === g).map((p) => (
              <label key={p.key} className="check" style={{ alignItems: 'flex-start' }}>
                <input type="checkbox" checked={locked || sel.has(p.key)} disabled={locked} onChange={() => toggle(p.key)} style={{ marginTop: 2 }} />
                <span>{p.label}{p.hint && <span className="tiny muted" style={{ display: 'block' }}>{p.hint}</span>}</span>
              </label>
            ))}
          </div>
        ))}
      </div>
    </Modal>
  );
}

type CatRow = { id: string; name: string; group: string; yearlyBudget: number | null; active: boolean; sort?: number };
/** Categories sit under a group, like the cash book's "Categories of expense" (Office Accessories › Office Supply). */
function Categories() {
  const { money, toast } = useApp();
  const { data, setData } = useLoad(() => api<{ categories: CatRow[] }>('categories?all=1'), []);
  const [name, setName] = useState('');
  const [group, setGroup] = useState('');
  if (!data) return <Loading />;
  const groups = [...new Set(data.categories.map((c) => c.group).filter(Boolean))];
  const add = async () => {
    try { setData(await api('categories', { body: { name, group: group.trim() || name.trim(), yearlyBudget: null, active: true } })); setName(''); } catch (e) { toast((e as Error).message); }
  };
  const update = async (c: CatRow) => {
    try { setData(await api(`categories/${c.id}`, { method: 'PUT', body: { name: c.name, group: c.group, yearlyBudget: c.yearlyBudget, active: c.active } })); toast('Saved'); } catch (e) { toast((e as Error).message); }
  };
  return (
    <div className="stack">
      <div className="card">
        <div className="card-head"><h2>Expense categories</h2></div>
        <div className="card-pad row wrap">
          <input className="input" style={{ flex: '1 1 180px' }} placeholder="Group, e.g. Office Accessories" value={group} onChange={(e) => setGroup(e.target.value)} list="cat-groups" />
          <input className="input" style={{ flex: '1 1 180px' }} placeholder="Category, e.g. Kitchen Supply" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn primary" onClick={add} disabled={!name.trim()}><Icon name="plus" /> Add</button>
        </div>
        <datalist id="cat-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Group</th><th>Category</th><th>Yearly budget</th><th>Active</th></tr></thead>
          <tbody>
            {data.categories.map((c) => (
              <tr key={c.id}>
                <td><input className="input" defaultValue={c.group} list="cat-groups" onBlur={(e) => e.target.value.trim() && e.target.value !== c.group && update({ ...c, group: e.target.value.trim() })} /></td>
                <td><input className="input" defaultValue={c.name} onBlur={(e) => e.target.value.trim() && e.target.value !== c.name && update({ ...c, name: e.target.value })} /></td>
                <td><input className="input num" inputMode="decimal" placeholder="No budget" defaultValue={c.yearlyBudget ?? ''} title={c.yearlyBudget ? money(c.yearlyBudget) : ''}
                  onBlur={(e) => { const v = e.target.value ? Number(e.target.value.replace(/[^\d.]/g, '')) : null; if (v !== c.yearlyBudget) update({ ...c, yearlyBudget: v }); }} /></td>
                <td><input type="checkbox" checked={c.active} onChange={(e) => update({ ...c, active: e.target.checked })} style={{ width: 18, height: 18 }} /></td>
              </tr>
            ))}
          </tbody>
        </table></div>
        <div className="card-pad tiny muted">Reports and the cash book total by group, with a % mark for each, and break groups down by category.</div>
      </div>
      <Projects />
    </div>
  );
}

/** Projects (e.g. MPT Project): picked on an expense line; each gets its own list in the cash book and reports. */
function Projects() {
  const { toast } = useApp();
  const { data, setData } = useLoad(() => api<{ projects: { id: string; name: string; active: boolean; used: number }[] }>('lists/projects?all=1'), []);
  const [name, setName] = useState('');
  if (!data) return <Loading />;
  const add = async () => { try { setData(await api('lists/projects', { body: { name, active: true } })); setName(''); } catch (e) { toast((e as Error).message); } };
  const upd = async (p: { id: string; name: string; active: boolean }) => { try { setData(await api(`lists/projects/${p.id}`, { method: 'PUT', body: { name: p.name, active: p.active } })); toast('Saved'); } catch (e) { toast((e as Error).message); } };
  return (
    <div className="card">
      <div className="card-head"><h2>Projects</h2></div>
      <div className="card-pad row"><input className="input grow" placeholder="New project, e.g. MPT Project" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && add()} /><button className="btn primary" onClick={add} disabled={!name.trim()}><Icon name="plus" /> Add</button></div>
      <table className="table">
        <thead><tr><th>Name</th><th className="right">Expense lines</th><th>Active</th></tr></thead>
        <tbody>
          {data.projects.length === 0 && <tr><td colSpan={3} className="muted small">No projects yet.</td></tr>}
          {data.projects.map((p) => (
            <tr key={p.id}>
              <td><input className="input" defaultValue={p.name} onBlur={(e) => e.target.value.trim() && e.target.value !== p.name && upd({ ...p, name: e.target.value.trim() })} /></td>
              <td className="right num">{p.used}</td>
              <td><input type="checkbox" checked={p.active} onChange={(e) => upd({ ...p, active: e.target.checked })} style={{ width: 18, height: 18 }} /></td>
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
