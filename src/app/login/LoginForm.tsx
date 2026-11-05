'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client';
import { Icon } from '@/components/ui';
import { ThemeToggle } from '@/components/ThemeToggle';
import { VersionTag } from '@/components/VersionTag';

const POINTS = [
  ['receipt', 'Claim in seconds', 'Add items and snap receipts from your phone.'],
  ['check', 'Fast approvals', 'Approvers get Telegram and email alerts right away.'],
  ['wallet', 'Petty cash in sync', 'Payouts are taken from the fund and logged automatically.'],
  ['chart', 'Clear reports', 'Monthly and yearly totals, Excel and receipts.'],
] as const;

export function LoginForm({ company, appName, logo, firstRun }: { company: string; appName: string; logo: string; firstRun: boolean }) {
  const router = useRouter();
  const [username, setU] = useState('');
  const [password, setP] = useState('');
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const [remember, setR] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await api('auth/login', { body: { username: username.trim(), password, remember } });
      router.replace('/'); router.refresh();
    } catch (err) { setError((err as Error).message); setBusy(false); }
  };
  const capsCheck = (e: React.KeyboardEvent) => setCaps(e.getModifierState?.('CapsLock') ?? false);

  return (
    <div className="auth">
      <aside className="auth-side">
        <div className="row" style={{ gap: 14 }}>
          <span className="logo-chip"><img src={logo} className="logo logo-sm" alt={company} /></span>
        </div>
        <div>
          <div className="eyebrow" style={{ marginBottom: 16 }}>{appName}{company && company !== 'Sunfix' ? ` · ${company}` : ''}</div>
          <h2 className="auth-title">Spend less time on expense claims.</h2>
          <div className="auth-points">
            {POINTS.map(([icon, t, d]) => (
              <div key={t} className="auth-point">
                <span><Icon name={icon} size={18} /></span>
                <div><b>{t}</b><div>{d}</div></div>
              </div>
            ))}
          </div>
        </div>
        <div className="tiny" style={{ color: 'rgba(255,255,255,.6)' }}>© {new Date().getFullYear()} {company}</div>
      </aside>

      <main className="auth-main">
        <form className="auth-form stack" onSubmit={submit} noValidate>
          <div className="auth-mobile-brand stack-sm" style={{ gap: 10 }}>
            <img src={logo} className="logo" alt={company} />
            <div className="eyebrow">{appName}</div>
          </div>
          <div>
            <div className="eyebrow hide-sm" style={{ marginBottom: 10 }}>Sign in</div>
            <h1>Welcome back</h1>
            <div className="muted small" style={{ marginTop: 4 }}>Sign in with the username your admin gave you.</div>
          </div>

          {error && <div className="alert error" role="alert">{error}</div>}
          {firstRun && (
            <div className="alert info small">
              <b>First time?</b> Sign in with username <code>admin</code> and password <code>admin</code>. You will be reminded to change it.
            </div>
          )}

          <label className="field">Username
            <div className="input-icon">
              <Icon name="user" size={18} />
              <input className="input" value={username} onChange={(e) => setU(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus required placeholder="e.g. mya.tun" />
            </div>
          </label>
          <label className="field">Password
            <div className="input-icon">
              <Icon name="lock" size={18} />
              <input className="input" type={show ? 'text' : 'password'} value={password} onChange={(e) => setP(e.target.value)} onKeyUp={capsCheck} onKeyDown={capsCheck}
                autoComplete="current-password" required placeholder="••••••••" style={{ paddingRight: 64 }} />
              <button type="button" className="input-action" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? 'Hide' : 'Show'}</button>
            </div>
            {caps && <span className="tiny" style={{ color: 'var(--amber)', fontWeight: 600 }}>Caps Lock is on</span>}
          </label>

          <div className="row between">
            <label className="check"><input type="checkbox" checked={remember} onChange={(e) => setR(e.target.checked)} /> Keep me signed in</label>
            <button type="button" className="btn ghost sm" style={{ color: 'var(--primary)', padding: 0 }} onClick={() => setForgot(!forgot)}>Forgot password?</button>
          </div>
          {forgot && <div className="alert info small">Ask your administrator (or anyone with the <b>Manage people</b> permission) to reset it in <b>Settings → People</b>. Then sign in with the new password and change it in your profile.</div>}

          <button className="btn primary block" style={{ height: 46 }} disabled={busy || !username.trim() || !password}>
            {busy ? <><span className="spinner" style={{ width: 16, height: 16, borderWidth: 2, borderTopColor: '#fff' }} /> Signing in…</> : 'Sign in'}
          </button>
          <div className="tiny muted" style={{ textAlign: 'center' }}>After 5 wrong passwords the account locks for one minute.</div>
          <div style={{ display: 'flex', justifyContent: 'center' }}><ThemeToggle /></div>
          <div className="auth-links"><a href="/privacy">Privacy Policy</a><a href="/support">Support</a></div>
          <div style={{ textAlign: 'center', marginTop: 8 }}><VersionTag /></div>
        </form>
      </main>
    </div>
  );
}
