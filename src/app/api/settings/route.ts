import { route, readJson } from '@/lib/http';
import { SettingsSchema } from '@/lib/schemas';
import { getSettings, saveSettings } from '@/lib/settings';
import { emailReady, emailVia, telegramReady } from '@/lib/notify';
import { appUrlFrom, getConfig } from '@/lib/config';
import { apnsReady, fcmReady } from '@/lib/push';

export const GET = route(async () => {
  const c = await getConfig();
  return {
    settings: await getSettings(),
    channels: { telegram: telegramReady(c), email: emailReady(c), emailVia: emailVia(c), appUrl: appUrlFrom(c), apns: apnsReady(c), fcm: fcmReady(c) },
  };
}, { perm: 'settings.manage' });
export const PUT = route(async ({ req }) => ({ settings: await saveSettings(await readJson(req, SettingsSchema)) }), { perm: 'settings.manage' });
