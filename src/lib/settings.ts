import { one, q, type Db } from './db';
import type { Settings } from './types';

export const defaultSettings = (): Settings => ({
  companyName: 'Sunfix',
  currency: 'MMK',
  timezone: 'Asia/Yangon',
  telegramGroupChatId: '',
  financeEmails: '',
  highValueThreshold: 0,
  maxAttachmentMb: 4,
  supportEmail: '',
  appName: 'Expense Claims',
  primaryColor: '#008b47',
  logoVersion: 0,
  claimNoFormat: 'EC-{YYYY}-{SEQ5}',
});

export async function getSettings(db?: Db): Promise<Settings> {
  const r = await one<{ data: Partial<Settings> }>('SELECT data FROM settings WHERE id = 1', [], db);
  return { ...defaultSettings(), ...(r?.data || {}) };
}

export async function saveSettings(s: Partial<Settings>, db?: Db) {
  const next = { ...(await getSettings(db)), ...s };
  await q('INSERT INTO settings (id, data) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data', [JSON.stringify(next)], db);
  return next;
}

/** Today's date (YYYY-MM-DD) in the company time zone. */
export function todayIn(tz: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
