'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client';

export default function LoginPage() {
  const router = useRouter();
  const [username, setU] = useState('');
  const [password, setP] = useState('');
  const [remember, setR] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await api('auth/login', { body: { username, password, remember } });
      router.replace('/'); router.refresh();
    } catch (err) { setError((err as Error).message); setBusy(false); }
  };

  return (
    <div className="login-wrap">
      <form className="card login-card stack" onSubmit={submit}>
        <div className="brand" style={{ padding: 0 }}><img src="/icon.svg" className="brand-mark" alt="" /><div>Expense Claims<small>Sign in to continue</small></div></div>
        {error && <div className="alert error">{error}</div>}
        <label className="field">Username<input className="input" value={username} onChange={(e) => setU(e.target.value)} autoComplete="username" autoCapitalize="none" autoFocus required /></label>
        <label className="field">Password<input className="input" type="password" value={password} onChange={(e) => setP(e.target.value)} autoComplete="current-password" required /></label>
        <label className="check"><input type="checkbox" checked={remember} onChange={(e) => setR(e.target.checked)} /> Keep me signed in</label>
        <button className="btn primary block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </div>
  );
}
