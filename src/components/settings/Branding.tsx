'use client';
import { useRef, useState } from 'react';
import { Icon, useApp } from '../ui';
import { api } from '@/lib/client';
import { DEFAULT_COLOR, logoUrl, themeCss } from '@/lib/theme';
import type { Settings } from '@/lib/types';

const PRESETS = [['#008b47', 'Sunfix green'], ['#0d6e80', 'Teal'], ['#187ecc', 'Blue'], ['#4f46e5', 'Indigo'], ['#b45309', 'Amber'], ['#c62828', 'Red'], ['#111e2a', 'Ink']];

/** Settings → Branding: app name, main colour and logo. Applies to every screen, emails and Excel files. */
export function Branding() {
  const { settings, toast } = useApp();
  const [s, setS] = useState<Settings>(settings);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const valid = /^#[0-9a-fA-F]{6}$/.test(s.primaryColor);

  const reloadWith = (msg: string) => { toast(msg); setTimeout(() => window.location.reload(), 600); };
  const save = async () => {
    setBusy(true); setErr('');
    try { await api('settings', { method: 'PUT', body: { appName: s.appName, primaryColor: s.primaryColor.toLowerCase() } }); reloadWith('Branding saved'); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  const upload = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true); setErr('');
    try { const fd = new FormData(); fd.append('file', f); const r = await api<{ settings: Settings }>('branding/logo', { form: fd }); setS({ ...s, logoVersion: r.settings.logoVersion }); reloadWith('Logo updated'); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  const resetLogo = async () => {
    if (!confirm('Go back to the Sunfix logo?')) return;
    setBusy(true);
    try { await api('branding/logo', { method: 'DELETE' }); reloadWith('Logo reset'); } catch (e) { setErr((e as Error).message); setBusy(false); }
  };

  return (
    <div className="stack">
      {err && <div className="alert error">{err}</div>}
      {/* Live preview of the colour before saving */}
      {valid && <style>{themeCss(s.primaryColor).replace(/:root/g, '.brand-preview')}</style>}
      <div className="grid two" style={{ alignItems: 'start' }}>
        <div className="card card-pad stack">
          <label className="field">App name (menu, sign-in page, emails, phone app lock)
            <input className="input" value={s.appName} maxLength={40} onChange={(e) => setS({ ...s, appName: e.target.value })} />
          </label>
          <div className="field">Main colour
            <div className="chips" style={{ marginTop: 4 }}>
              {PRESETS.map(([c, n]) => (
                <button key={c} type="button" className={`chip${s.primaryColor.toLowerCase() === c ? ' on' : ''}`} onClick={() => setS({ ...s, primaryColor: c })} title={n}>
                  <span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 4, background: c, marginRight: 6, verticalAlign: -1, border: '1px solid rgba(0,0,0,.1)' }} />{n}
                </button>
              ))}
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              <input type="color" value={valid ? s.primaryColor : DEFAULT_COLOR} onChange={(e) => setS({ ...s, primaryColor: e.target.value })} style={{ width: 46, height: 42, border: 0, background: 'none', padding: 0 }} aria-label="Pick a colour" />
              <input className="input num" style={{ maxWidth: 140 }} value={s.primaryColor} onChange={(e) => setS({ ...s, primaryColor: e.target.value.trim() })} placeholder="#008b47" />
              {!valid && <span className="tiny" style={{ color: 'var(--red)' }}>Use a colour like #008b47</span>}
            </div>
          </div>
          <div className="row"><button className="btn primary" onClick={save} disabled={busy || !valid || !s.appName.trim()}>{busy ? 'Saving…' : 'Save name and colour'}</button></div>
        </div>

        <div className="stack">
          <div className="card brand-preview">
            <div className="card-head"><h2>Preview</h2></div>
            <div className="card-pad stack-sm">
              <div className="row"><img src={logoUrl(s)} className="logo" alt="" /><span className="eyebrow">{s.appName || 'App name'}</span></div>
              <div className="row wrap"><button className="btn primary sm">Primary button</button><span className="badge t-green">Paid</span><a className="small" style={{ color: 'var(--primary)' }}>A link</a></div>
              <div className="meter"><div style={{ width: '62%' }} /></div>
            </div>
          </div>
          <div className="card card-pad stack-sm">
            <h2>Logo</h2>
            <div className="logo-box"><img src={logoUrl(s)} alt="Current logo" /></div>
            <div className="tiny muted">PNG with a transparent background works best (a wide logo, about 300 × 60 px). Max 1 MB.</div>
            <div className="row wrap">
              <button className="btn sm" onClick={() => file.current?.click()} disabled={busy}><Icon name="clip" /> Upload logo</button>
              {s.logoVersion ? <button className="btn ghost sm danger" onClick={resetLogo} disabled={busy}>Use Sunfix logo</button> : null}
              <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
