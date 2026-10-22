/* Integration settings (Telegram, email, push, app URL). An admin can enter them in Settings → Integrations; they are stored
   encrypted in app_secrets. A value saved in Settings wins; otherwise the Vercel environment variable of the same name is used. */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { q, type Db } from './db';

export const CONFIG_FIELDS = [
  { key: 'APP_URL', group: 'App', label: 'App address (used in alert links)', secret: false, placeholder: 'https://expenses.sunfix.com' },
  { key: 'TELEGRAM_BOT_TOKEN', group: 'Telegram', label: 'Bot token (from @BotFather)', secret: true, placeholder: '123456789:AA…' },
  { key: 'RESEND_API_KEY', group: 'Email', label: 'Resend API key', secret: true, placeholder: 're_…' },
  { key: 'SMTP_HOST', group: 'Email', label: 'SMTP server', secret: false, placeholder: 'smtp.gmail.com' },
  { key: 'SMTP_PORT', group: 'Email', label: 'SMTP port', secret: false, placeholder: '465' },
  { key: 'SMTP_USER', group: 'Email', label: 'SMTP username', secret: false, placeholder: 'claims@sunfix.com' },
  { key: 'SMTP_PASS', group: 'Email', label: 'SMTP password / app password', secret: true, placeholder: '' },
  { key: 'MAIL_FROM', group: 'Email', label: 'Sender', secret: false, placeholder: 'Sunfix Expense Claims <claims@sunfix.com>' },
  { key: 'APNS_KEY', group: 'iPhone push', label: 'APNs key (.p8 file contents)', secret: true, placeholder: '-----BEGIN PRIVATE KEY-----', multiline: true },
  { key: 'APNS_KEY_ID', group: 'iPhone push', label: 'Key ID', secret: false, placeholder: 'ABC123DEFG' },
  { key: 'APNS_TEAM_ID', group: 'iPhone push', label: 'Team ID', secret: false, placeholder: 'TEAM123456' },
  { key: 'APNS_BUNDLE_ID', group: 'iPhone push', label: 'App bundle ID', secret: false, placeholder: 'com.sunfix.expenseclaims' },
  { key: 'FCM_SERVICE_ACCOUNT', group: 'Android push', label: 'Firebase service-account JSON', secret: true, placeholder: '{"type":"service_account",…}', multiline: true },
] as const;

export type ConfigKey = (typeof CONFIG_FIELDS)[number]['key'];
export type Config = Record<ConfigKey, string>;
const KEYS = CONFIG_FIELDS.map((f) => f.key) as ConfigKey[];
const isKey = (k: string): k is ConfigKey => (KEYS as string[]).includes(k);

/* AES-256-GCM. The key comes from APP_SECRET (set it in Vercel); without it, from the database address, which at least
   keeps a database dump alone from revealing the values. */
const encKey = () => createHash('sha256').update(process.env.APP_SECRET || process.env.DATABASE_URL || 'expense-claims').digest();
function seal(plain: string) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', encKey(), iv);
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `v1:${iv.toString('base64')}:${c.getAuthTag().toString('base64')}:${data.toString('base64')}`;
}
function open(sealed: string) {
  const [v, iv, tag, data] = sealed.split(':');
  if (v !== 'v1') return '';
  try {
    const d = createDecipheriv('aes-256-gcm', encKey(), Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
  } catch { return ''; } // APP_SECRET changed: treat as not set
}

let cache: { at: number; stored: Partial<Config> } | null = null;
async function stored(db?: Db): Promise<Partial<Config>> {
  if (cache && Date.now() - cache.at < 15_000) return cache.stored;
  const rows = await q<{ key: string; value: string }>('SELECT key, value FROM app_secrets', [], db);
  const out: Partial<Config> = {};
  for (const r of rows) if (isKey(r.key)) out[r.key] = open(r.value);
  cache = { at: Date.now(), stored: out };
  return out;
}

/** Every integration value: Settings first, then the environment. */
export async function getConfig(db?: Db): Promise<Config> {
  const s = await stored(db);
  return Object.fromEntries(KEYS.map((k) => [k, (s[k] || process.env[k] || '').trim()])) as Config;
}

/** For the Settings screen: where each value comes from, never the secret itself. */
export async function describeConfig() {
  const s = await stored();
  return CONFIG_FIELDS.map((f) => {
    const db = s[f.key] || '', env = (process.env[f.key] || '').trim();
    const value = db || env;
    return {
      ...f, source: db ? 'settings' : env ? 'env' : 'none',
      // Secrets are shown as a short hint only; plain values are shown in full.
      value: f.secret ? '' : value, hint: f.secret && value ? `••••${value.replace(/\s+/g, '').slice(-4)}` : '',
    };
  });
}

/** Saves the given values. An empty string clears the Settings value (the environment variable, if any, applies again). */
export async function saveConfig(values: Record<string, string>, userId: string) {
  for (const [k, v] of Object.entries(values)) {
    if (!isKey(k)) continue;
    const val = v.trim();
    if (!val) await q('DELETE FROM app_secrets WHERE key = $1', [k]);
    else await q(`INSERT INTO app_secrets (key, value, updated_by) VALUES ($1,$2,$3)
                  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`, [k, seal(val), userId]);
  }
  cache = null;
}

export const appUrlFrom = (c: Config) =>
  (c.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000')).replace(/\/$/, '');
