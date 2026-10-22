import { route, readJson } from '@/lib/http';
import { SettingsSchema } from '@/lib/schemas';
import { getSettings, saveSettings } from '@/lib/settings';
import { emailReady, telegramReady, appUrl } from '@/lib/notify';
import { apnsReady, fcmReady } from '@/lib/push';

export const GET = route(async () => ({
  settings: await getSettings(),
  channels: { telegram: telegramReady(), email: emailReady(), emailVia: process.env.RESEND_API_KEY ? 'Resend' : process.env.SMTP_HOST ? 'SMTP' : '', appUrl: appUrl(), apns: apnsReady(), fcm: fcmReady() },
}), { perm: 'settings.manage' });
export const PUT = route(async ({ req }) => ({ settings: await saveSettings(await readJson(req, SettingsSchema)) }), { perm: 'settings.manage' });
