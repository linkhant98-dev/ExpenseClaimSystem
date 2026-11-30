'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon, Modal, initials, useApp } from '@/components/ui';
import { SignatureCard } from '@/components/SignaturePad';
import { api } from '@/lib/client';
import { biometry, forgetPushToken, isNative, lockEnabled, setLockEnabled, verifyBiometric, type Biometry } from '@/lib/native';
import type { PublicUser } from '@/lib/types';
import { AboutApp } from '@/components/VersionTag';
import { BackButton } from '@/components/BackButton';

export default function Profile() {
  const { user, setUser, toast, settings } = useApp();
  const router = useRouter();
  const [f, setF] = useState({ name: user.name, email: user.email, telegramChatId: user.telegramChatId, notifyEmail: user.notifyEmail, notifyTelegram: user.notifyTelegram, notifyPush: user.notifyPush, approverId: user.approverId ?? '' });
  const [bio, setBio] = useState<Biometry>({ available: false, label: '' });
  const [lock, setLock] = useState(false);
  const [native, setNative] = useState(false);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => { setNative(isNative()); setLock(lockEnabled()); biometry().then(setBio); }, []);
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
  const logout = async () => { await forgetPushToken(); await api('auth/logout', { method: 'POST' }); router.replace('/login'); router.refresh(); };
  const toggleLock = async (on: boolean) => {
    if (on) {
      try { await verifyBiometric(`Unlock ${settings.appName}`, `Turn on ${bio.label} unlock`); } catch { return toast(`${bio.label} was not confirmed.`); }
    }
    setLockEnabled(on); setLock(on); toast(on ? `${bio.label} unlock is on` : `${bio.label} unlock is off`);
  };
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });

  return (
    <div className="page stack" style={{ maxWidth: 760 }}>
      <div className="row">
        <div className="avatar" style={{ width: 54, height: 54, fontSize: 19 }}>{initials(user.name)}</div>
        <div className="grow page-title"><BackButton fallback="/more" mobileOnly /><h1>{user.name}</h1><div className="muted small">@{user.username} · {user.roleName}{user.position ? ` · ${user.position}` : ''}{user.department ? ` · ${user.department}` : ''}</div></div>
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
          <label className="check full"><input type="checkbox" checked={f.notifyPush} onChange={(e) => set({ notifyPush: e.target.checked })} /> Phone notifications (iPhone / Android app)</label>
        </div>
        <div className="modal-foot"><button className="btn primary" onClick={save}>Save</button></div>
      </div>
      <SignatureCard />
      <div className="card">
        <div className="card-head"><h2>Change password</h2></div>
        <div className="card-pad form-grid">
          <label className="field full">Current password<input className="input" type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" /></label>
          <label className="field">New password<input className="input" type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" /></label>
          <label className="field">New password again<input className="input" type="password" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} autoComplete="new-password" /></label>
        </div>
        <div className="modal-foot"><button className="btn" onClick={changePw} disabled={!pw.current || pw.next.length < 6}>Change password</button></div>
      </div>
      {native && (
        <div className="card">
          <div className="card-head"><h2>App lock</h2></div>
          <div className="card-pad stack-sm">
            {bio.available ? <>
              <label className="check"><input type="checkbox" checked={lock} onChange={(e) => toggleLock(e.target.checked)} /> Lock the app with {bio.label}</label>
              <div className="tiny muted">Asks for {bio.label} when you open the app and after a minute in the background. Your {bio.label} data stays on this phone.</div>
            </> : <div className="small muted">Set up Face ID, Touch ID or a fingerprint in your phone&apos;s settings to lock this app.</div>}
          </div>
        </div>
      )}
      <div className="card">
        <div className="card-head"><h2>Privacy</h2></div>
        <div className="card-pad stack-sm small">
          <div className="row wrap" style={{ gap: 16 }}><Link href="/privacy">Privacy Policy</Link><Link href="/support">Support</Link><Link href="/account-deletion">About account deletion</Link></div>
          <div className="row between wrap" style={{ marginTop: 8 }}>
            <div className="muted grow" style={{ minWidth: 220 }}>Permanently delete your account and personal details. Submitted and paid claims are kept as company accounting records.</div>
            <button className="btn danger" onClick={() => setDeleting(true)}><Icon name="trash" /> Delete my account</button>
          </div>
        </div>
      </div>
      <AboutApp />
      {deleting && <DeleteAccount onClose={() => setDeleting(false)} />}
    </div>
  );
}

function DeleteAccount({ onClose }: { onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const del = async () => {
    setBusy(true); setErr('');
    try {
      await forgetPushToken();
      await api('profile/delete', { body: { password, confirm } });
      window.location.href = '/login';
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <Modal title="Delete my account" onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Keep my account</button>
      <button className="btn danger solid" disabled={busy || confirm !== 'DELETE' || !password} onClick={del}>{busy ? 'Deleting…' : 'Delete permanently'}</button>
    </>}>
      <div className="stack">
        {err && <div className="alert error">{err}</div>}
        <div className="alert warn small">This cannot be undone. Your name, email, Telegram link, phone notifications and sign-in are erased, your drafts are deleted and claims waiting for approval are cancelled. Submitted and paid claims stay as company accounting records.</div>
        <label className="field">Type DELETE to confirm<input className="input" value={confirm} onChange={(e) => setConfirm(e.target.value.toUpperCase())} autoCapitalize="characters" placeholder="DELETE" /></label>
        <label className="field">Your password<input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></label>
      </div>
    </Modal>
  );
}
