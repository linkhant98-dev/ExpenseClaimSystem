'use client';
import { useState } from 'react';
import { Loading, useApp, useLoad } from '../ui';
import { api } from '@/lib/client';

interface Field { key: string; group: string; label: string; secret: boolean; placeholder: string; multiline?: boolean; source: 'settings' | 'env' | 'none'; value: string; hint: string }

const GROUP_HELP: Record<string, string> = {
  App: 'The address people open. Links in Telegram, email and phone notifications use it.',
  Telegram: 'Create a bot with @BotFather in Telegram and paste its token. People then connect their own Telegram from Profile.',
  Email: 'Use Resend (paste an API key) or any SMTP server, e.g. Gmail: smtp.gmail.com, port 465 and an App Password. Resend is used if both are filled in.',
  'iPhone push': 'Apple Developer → Keys → + → Apple Push Notifications service. Paste the whole .p8 file.',
  'Android push': 'Firebase console → Project settings → Service accounts → Generate new private key. Paste the whole JSON file.',
};

/** Settings → Integrations: keys stored encrypted in the database. Secrets are never shown again, only their last 4 characters. */
export function Integrations() {
  const { toast } = useApp();
  const { data, setData } = useLoad(() => api<{ fields: Field[] }>('settings/integrations'), []);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!data) return <Loading />;
  const groups = [...new Set(data.fields.map((f) => f.group))];
  const dirty = Object.keys(edits).length > 0;
  const save = async (values: Record<string, string>, msg: string) => {
    setBusy(true); setErr('');
    try { setData(await api('settings/integrations', { method: 'PUT', body: { values } })); setEdits({}); toast(msg); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const badge = (f: Field) => f.source === 'settings' ? <span className="badge t-green">Saved here</span>
    : f.source === 'env' ? <span className="badge t-blue" title="From a Vercel environment variable">From Vercel</span> : <span className="badge t-gray">Not set</span>;

  return (
    <div className="stack">
      <div className="alert info small">Values saved here are encrypted in the database and take effect within 15 seconds, with no redeploy. A value saved here replaces the Vercel environment variable of the same name; clear it to use the Vercel value again.</div>
      {err && <div className="alert error">{err}</div>}
      {groups.map((g) => (
        <div key={g} className="card">
          <div className="card-head"><h2>{g}</h2></div>
          <div className="card-pad stack">
            <div className="small muted">{GROUP_HELP[g]}</div>
            {data.fields.filter((f) => f.group === g).map((f) => {
              const v = edits[f.key];
              const shown = v ?? (f.secret ? '' : f.value);
              const set = (x: string) => setEdits({ ...edits, [f.key]: x });
              return (
                <div key={f.key} className="stack-sm">
                  <div className="row between wrap" style={{ gap: 8 }}>
                    <span className="small" style={{ fontWeight: 600 }}>{f.label} <code className="tiny">{f.key}</code></span>
                    <span className="row" style={{ gap: 6 }}>{badge(f)}{f.secret && f.hint && v === undefined && <span className="tiny muted num">{f.hint}</span>}</span>
                  </div>
                  {f.multiline
                    ? <textarea className="input" rows={4} style={{ fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 12 }} value={shown} placeholder={f.secret && f.hint ? 'Saved. Paste a new value to replace it.' : f.placeholder} onChange={(e) => set(e.target.value)} spellCheck={false} />
                    : <input className="input" type={f.secret ? 'password' : 'text'} autoComplete="off" value={shown} placeholder={f.secret && f.hint ? 'Saved. Type a new value to replace it.' : f.placeholder} onChange={(e) => set(e.target.value)} spellCheck={false} />}
                  {f.source === 'settings' && <div><button type="button" className="btn ghost sm danger" style={{ padding: 0 }} disabled={busy} onClick={() => confirm(`Clear ${f.label}?`) && save({ [f.key]: '' }, 'Cleared')}>Clear the saved value</button></div>}
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <div className="action-bar sticky" style={{ justifyContent: 'flex-end' }}>
        {dirty && <button className="btn" onClick={() => setEdits({})} disabled={busy}>Discard changes</button>}
        <button className="btn primary" disabled={!dirty || busy} onClick={() => save(Object.fromEntries(Object.entries(edits).filter(([k, x]) => x.trim() || !data.fields.find((f) => f.key === k)?.secret)), 'Integrations saved')}>{busy ? 'Saving…' : 'Save integrations'}</button>
      </div>
    </div>
  );
}
