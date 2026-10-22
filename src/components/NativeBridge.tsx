'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from './ui';
import { api } from '@/lib/client';
import { biometry, forgetPushToken, isNative, lockEnabled, setupPush, verifyBiometric } from '@/lib/native';

/** Lock again when the app comes back after this long in the background. */
const RELOCK_MS = 60_000;

/** Inside the iOS/Android app: registers for notifications and shows the Face ID / fingerprint lock. Renders nothing on the web. */
export function NativeBridge() {
  const router = useRouter();
  const [locked, setLocked] = useState(false);
  const [label, setLabel] = useState('Face ID');
  const [err, setErr] = useState('');
  const hiddenAt = useRef(0);

  const unlock = useCallback(async () => {
    setErr('');
    try { await verifyBiometric('Unlock to see your expense claims'); setLocked(false); }
    catch { setErr('Not recognised. Try again, or sign in with your password.'); }
  }, []);

  useEffect(() => {
    if (!isNative()) return;
    setupPush((url) => router.push(url)).catch(() => {});
    biometry().then((b) => b.label && setLabel(b.label));
    if (lockEnabled()) { setLocked(true); unlock(); }
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt.current = Date.now();
      else if (lockEnabled() && hiddenAt.current && Date.now() - hiddenAt.current > RELOCK_MS) { setLocked(true); unlock(); }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [router, unlock]);

  if (!locked) return null;
  const usePassword = async () => {
    await forgetPushToken();
    await api('auth/logout', { method: 'POST' }).catch(() => {});
    window.location.href = '/login';
  };
  return (
    <div className="lock-screen" role="dialog" aria-modal aria-label="App locked">
      <img src="/sunfix-logo.png" className="logo" alt="Sunfix" />
      <div className="lock-icon"><Icon name="lock" size={30} /></div>
      <h2>Expense Claims is locked</h2>
      <p className="muted small">Use {label} to continue.</p>
      {err && <div className="alert error small">{err}</div>}
      <button className="btn primary" style={{ minWidth: 220 }} onClick={unlock}>Unlock with {label}</button>
      <button className="btn ghost" onClick={usePassword}>Sign in with password instead</button>
    </div>
  );
}
