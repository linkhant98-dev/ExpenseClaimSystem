'use client';
import { useEffect, useState } from 'react';

type Mode = 'light' | 'dark' | 'system';
const KEY = 'ec-theme';

/** Runs before the page is drawn (in <head>), so a saved Dark choice never flashes white. */
/** Runs before the page draws: the chosen theme, and whether the side menu is hidden (see Shell). */
export const THEME_SCRIPT = `try{var t=localStorage.getItem('${KEY}');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t;if(localStorage.getItem('ec.nav')==='hidden')document.documentElement.dataset.nav='hidden'}catch(e){}`;

const ICON: Record<Mode, React.ReactNode> = {
  light: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  dark: <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />,
  system: <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>,
};
const LABEL: Record<Mode, string> = { light: 'Light', dark: 'Dark', system: 'Same as device' };

/** Light / Dark / Same as device, remembered on this device. */
export function ThemeToggle() {
  const [mode, setMode] = useState<Mode>('system');
  useEffect(() => { try { const t = localStorage.getItem(KEY); if (t === 'light' || t === 'dark') setMode(t); } catch { /* private mode */ } }, []);
  const pick = (m: Mode) => {
    setMode(m);
    try { if (m === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, m); } catch { /* private mode */ }
    if (m === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = m;
  };
  return (
    <div className="theme-switch" role="radiogroup" aria-label="Theme">
      {(['light', 'dark', 'system'] as Mode[]).map((m) => (
        <button key={m} type="button" role="radio" aria-checked={mode === m} aria-label={LABEL[m]} title={LABEL[m]} className={mode === m ? 'on' : ''} onClick={() => pick(m)}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">{ICON[m]}</svg>
        </button>
      ))}
    </div>
  );
}
