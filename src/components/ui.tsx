'use client';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { STATUS, fmtMoney } from '@/lib/client';
import type { ClaimStatus, PublicUser, Settings } from '@/lib/types';
import type { Perm } from '@/lib/perms';

/* ---------- icons (24px stroke) ---------- */
const P: Record<string, ReactNode> = {
  home: <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /></>,
  receipt: <><path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z" /><path d="M9 8h6M9 12h6" /></>,
  check: <><path d="M20 6 9 17l-5-5" /></>,
  inbox: <><path d="M3 13h5l1.5 3h5L16 13h5" /><path d="M5 5h14l2 8v6H3v-6z" /></>,
  wallet: <><rect x="3" y="6" width="18" height="14" rx="2" /><path d="M3 10h18M16 15h2" /><path d="M6 6V4h11v2" /></>,
  chart: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>,
  trend: <><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1A2 2 0 1 1 4.3 17l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1A2 2 0 1 1 7 4.3l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1A2 2 0 1 1 19.7 7l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  lock: <><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
  shield: <><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
  x: <><path d="M18 6 6 18M6 6l12 12" /></>,
  trash: <><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></>,
  download: <><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></>,
  camera: <><path d="M3 8h4l2-3h6l2 3h4v12H3z" /><circle cx="12" cy="13" r="4" /></>,
  clip: <><path d="m21 11-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7" /></>,
  arrowLeft: <><path d="M19 12H5M12 19l-7-7 7-7" /></>,
  chevronLeft: <><path d="m15 18-6-6 6-6" /></>,
  chevronRight: <><path d="m9 18 6-6-6-6" /></>,
  minus: <><path d="M5 12h14" /></>,
  folder: <><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></>,
  logout: <><path d="M9 21H5V3h4M16 17l5-5-5-5M21 12H9" /></>,
  send: <><path d="M22 2 11 13M22 2l-7 20-4-9-9-4z" /></>,
  bell: <><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4" /></>,
  file: <><path d="M14 3H6v18h12V7z" /><path d="M14 3v4h4" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  more: <><circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" /></>,
  share: <><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" /></>,
};
export function Icon({ name, size }: { name: keyof typeof P | string; size?: number }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" width={size} height={size} aria-hidden>{P[name]}</svg>;
}

/** On an advance, "paid" means the money was handed out but not settled yet. */
export function StatusBadge({ status, kind }: { status: ClaimStatus; kind?: 'claim' | 'advance' }) {
  const s = kind === 'advance' && status === 'paid' ? { label: 'Disbursed', tone: 'blue' } : kind === 'advance' && status === 'approved' ? { label: 'To disburse', tone: 'blue' } : STATUS[status];
  return <span className={`badge t-${s.tone}`}>{s.label}</span>;
}

export function Loading() { return <div className="loading"><div className="spinner" /></div>; }

export function Empty({ icon = 'receipt', children }: { icon?: string; children: ReactNode }) {
  return <div className="empty"><Icon name={icon} /><div>{children}</div></div>;
}

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal aria-label={title}>
        <div className="modal-head"><h2>{title}</h2><button className="btn ghost icon sm" onClick={onClose} aria-label="Close"><Icon name="x" /></button></div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

/* ---------- app context: who is signed in, settings, toasts ---------- */
interface AppCtx { user: PublicUser; settings: Settings; can: (p: Perm) => boolean; money: (n: number) => string; toast: (msg: string) => void; refreshUser: () => Promise<void>; setUser: (u: PublicUser) => void }
const Ctx = createContext<AppCtx | null>(null);
export const useApp = () => useContext(Ctx)!;

export function AppProvider({ user: u0, settings, children }: { user: PublicUser; settings: Settings; children: ReactNode }) {
  const [user, setUser] = useState(u0);
  const [msg, setMsg] = useState('');
  // Longer messages (errors) stay up longer so they can be read.
  const toast = useCallback((m: string) => { setMsg(m); setTimeout(() => setMsg((x) => (x === m ? '' : x)), Math.max(3200, m.length * 70)); }, []);
  const money = useCallback((n: number) => fmtMoney(n, settings.currency), [settings.currency]);
  const can = useCallback((p: Perm) => user.permissions.includes(p), [user.permissions]);
  const refreshUser = useCallback(async () => {
    const r = await fetch('/api/auth/me').then((x) => x.json());
    if (r.user) setUser(r.user);
  }, []);
  return (
    <Ctx.Provider value={{ user, settings, can, money, toast, refreshUser, setUser }}>
      {children}
      {msg && <div className="toast" role="status">{msg}</div>}
    </Ctx.Provider>
  );
}

export function Kpi({ label, value, sub, href }: { label: string; value: ReactNode; sub?: ReactNode; href?: string }) {
  const body = <><div className="label">{label}</div><div className="value">{value}</div>{sub && <div className="sub">{sub}</div>}</>;
  return href ? <a href={href} className="card kpi">{body}</a> : <div className="card kpi">{body}</div>;
}

/** Monthly bars. `a` is the main series, `b` an optional stacked series (e.g. pending). */
export function MonthBars({ data, labels, fmt, highlight, onPick }: {
  data: { a: number; b?: number }[]; labels: string[]; fmt: (n: number) => string; highlight?: number; onPick?: (i: number) => void;
}) {
  const max = Math.max(1, ...data.map((d) => d.a + (d.b || 0)));
  return (
    <div className="bars" role="img" aria-label="Monthly totals">
      {data.map((d, i) => {
        const t = d.a + (d.b || 0);
        return (
          <div key={i} className={`bar-col${highlight === i ? ' on' : ''}`} onClick={() => onPick?.(i)} style={{ cursor: onPick ? 'pointer' : undefined }} title={`${labels[i]}: ${fmt(t)}`}>
            <div className="bar-val">{t ? fmt(t) : ''}</div>
            <div className="bar-stack" style={{ height: `${Math.max(1.5, (t / max) * 100)}%` }}>
              <div style={{ height: `${t ? (d.a / t) * 100 : 0}%`, background: 'var(--chart-1)' }} />
              {d.b ? <div style={{ height: `${(d.b / t) * 100}%`, background: 'var(--chart-2)' }} /> : null}
            </div>
            <div className="bar-label">{labels[i]}</div>
          </div>
        );
      })}
    </div>
  );
}

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    setError('');
    fn().then((d) => live && setData(d)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [...deps, n]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, reload: () => setN((x) => x + 1), setData };
}

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join('') || '?';
}
