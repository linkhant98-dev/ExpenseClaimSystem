import { z } from 'zod';
import { route, readJson, HttpError } from '@/lib/http';
import { describeConfig, saveConfig } from '@/lib/config';

/** Integration keys. Secrets are never sent back, only "set ••••abcd" and where they come from. */
export const GET = route(async () => ({ fields: await describeConfig() }), { perm: 'settings.manage' });

const Body = z.object({ values: z.record(z.string(), z.string().max(20_000)) });
export const PUT = route(async ({ req, user }) => {
  const { values } = await readJson(req, Body);
  if (values.FCM_SERVICE_ACCOUNT?.trim()) {
    try {
      const j = JSON.parse(values.FCM_SERVICE_ACCOUNT);
      if (!j.client_email || !j.private_key || !j.project_id) throw new Error();
    } catch { throw new HttpError(400, 'bad_fcm', 'The Firebase service account must be the JSON file from Firebase (with client_email, private_key and project_id).'); }
  }
  if (values.APNS_KEY?.trim() && !values.APNS_KEY.includes('PRIVATE KEY')) throw new HttpError(400, 'bad_apns', 'The APNs key must be the contents of the .p8 file, starting with -----BEGIN PRIVATE KEY-----.');
  if (values.APP_URL?.trim() && !/^https?:\/\/[^\s/]+/.test(values.APP_URL.trim())) throw new HttpError(400, 'bad_url', 'The app address must start with https://');
  await saveConfig(values, user.id);
  return { fields: await describeConfig() };
}, { perm: 'settings.manage' });
