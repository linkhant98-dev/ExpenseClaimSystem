'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon, initials, useApp } from '@/components/ui';
import { api, ROLE_LABEL } from '@/lib/client';
import type { PublicUser } from '@/lib/types';

export default function Profile() {
  const { user, setUser, toast } = useApp();
  const router = useRouter();
  const [f, setF] = useState({ name: user.name, email: user.email, telegramChatId: user.telegramChatId, notifyEmail: user.notifyEmail, notifyTelegram: user.notifyTelegram, approverId: user.approverId ?? '' });
  const [approvers, setApprovers] = useState<{ id: string; name: string }[]>([]);
  const [pw, setPw] = useState({ current: '', next: '', again: '' });
  const [tg, setTg] = useState<{ url: string; waiting: boolean }>({ url: '', waiting: false });
  const [err, setErr] = useState('');
  useEffect(() => { api<{ approvers: { id: string; name: string }[] }>('users').then((r) => setApprovers(r.approvers.filter((a) => a.id !== user.id))).catch(() => {}); }, [user.id]);

  const save = async () => {
    setErr('');
    try { const r = await api<{ user: PublicUser }>('profile', { method: 'PUT', body: { ...f, approverId: f.approverId || null } }); setUser(r.user); toast('Profile saved'); }
    catch (e) { setErr((e as Error).message); }
  };
  const changePw = async () => {
    setErr('');
    if (pw.next !== pw.again) return setErr('The new passwords do not match.');
    try { await api('profile/password', { body: { current: pw.current, next: pw.next } }); setPw({ current: '', next: '', again: '' }); setUser({ ...user, defaultPw: false }); toast('Password changed'); }
    catch (e) { setErr((e as Error).message); }
  };
  const connect = async () => {
    try {
      const r = await api<{ ok: boolean; url: string; error?: string }>('profile/telegram');
      if (!r.ok) return toast(r.error || 'Telegram is not set up yet — ask your admin.');
      setTg({ url: r.url, waiting: true });
      window.open(r.url, '_blank');
    } catch (e) { toast((e as Error).message); }
  };
  const check = async () => {
    const r = await api<{ chatId: string }>('profile/telegram', { method: 'POST' });
    if (r.chatId) { setF({ ...f, telegramChatId: r.chatId, notifyTelegram: true }); setUser({ ...user, telegramChatId: r.chatId, notifyTelegram: true }); setTg({ url: '', waiting: false }); toast('Telegram connected ✓ — check your Telegram'); }
    else toast('Not found yet. Press Start in Telegram, then try again.');
  };
  const test = async (channel: 'telegram' | 'email') => {
    const r = await api<{ ok: boolean; error?: string }>('settings/test', { body: { channel, target: channel === 'email' ? f.email : f.telegramChatId } }).catch((e) => ({ ok: false, error: e.message }));
    toast(r.ok ? 'Test sent ✓' : `Failed: ${r.error}`);
  };
  const logout = async () => { await api('auth/logout', { method: 'POST' }); router.replace('/login'); router.refresh(); };
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });

  return (
    <div className="page stack" style={{ maxWidth: 760 }}>
      <div className="row">
        <div className="avatar" style={{ width: 54, height: 54, fontSize: 19 }}>{initials(user.name)}</div>
        <div className="grow"><h1>{user.name}</h1><div className="muted small">@{user.username} · {ROLE_LABEL[user.role]}{user.department ? ` · ${user.department}` : ''}</div></div>
        <button className="btn" onClick={logout}><Icon name="logout" /> Sign out</button>
      </div>
      {err && <div className="alert error">{err}</div>}
      <div className="card">
        <div className="card-head"><h2>My details & alerts</h2></div>
        <div className="card-pad form-grid">
          <label className="field">Name<input className="input" value={f.name} onChange={(e) => set({ name: e.target.value })} /></label>
          <label className="field">Default approver
            <select className="input" value={f.approverId} onChange={(e) => set({ approverId: e.target.value })}>
              <option value="">Finance / admin team</option>{approvers.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          <label className="field full">Email<div className="row"><input className="input grow" type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} /><button className="btn" onClick={() => test('email')} disabled={!f.email}>Test</button></div></label>
          <label className="check"><input type="checkbox" checked={f.notifyEmail} onChange={(e) => set({ notifyEmail: e.target.checked })} /> Email me about my claims and approvals</label>
          <div />
          <div className="full stack-sm">
            <div className="field" style={{ fontSize: 13 }}>Telegram</div>
            {f.telegramChatId
              ? <div className="row wrap"><span className="badge t-green">Connected · {f.telegramChatId}</span><button className="btn sm" onClick={() => test('telegram')}>Test</button><button className="btn sm ghost" onClick={() => set({ telegramChatId: '' })}>Disconnect</button></div>
              : <div className="row wrap"><button className="btn" onClick={connect}><Icon name="send" /> Connect Telegram</button>{tg.waiting && <button className="btn primary" onClick={check}>I pressed Start — check</button>}</div>}
            {tg.waiting && <div className="tiny muted">Telegram opened. Press <b>Start</b> in the bot chat, then come back and press “check”. <a href={tg.url} target="_blank" rel="noreferrer">Open again</a></div>}
          </div>
          <label className="check"><input type="checkbox" checked={f.notifyTelegram} onChange={(e) => set({ notifyTelegram: e.target.checked })} /> Telegram me about my claims and approvals</label>
        </div>
        <div className="modal-foot"><button className="btn primary" onClick={save}>Save</button></div>
      </div>
      <div className="card">
        <div className="card-head"><h2>Change password</h2></div>
        <div className="card-pad form-grid">
          <label className="field full">Current password<input className="input" type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" /></label>
          <label className="field">New password<input className="input" type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" /></label>
          <label className="field">New password again<input className="input" type="password" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} autoComplete="new-password" /></label>
        </div>
        <div className="modal-foot"><button className="btn" onClick={changePw} disabled={!pw.current || pw.next.length < 6}>Change password</button></div>
      </div>
    </div>
  );
}
