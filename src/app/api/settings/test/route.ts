import { z } from 'zod';
import { route, readJson } from '@/lib/http';
import { sendEmail, sendTelegram } from '@/lib/notify';
import { getSettings } from '@/lib/settings';

const Body = z.object({ channel: z.enum(['telegram', 'email']), target: z.string().trim().min(1).max(200) });

/** Sends a test message. Anyone can test their own Telegram chat ID / email from their profile. */
export const POST = route(async ({ req, user }) => {
  const b = await readJson(req, Body);
  const app = (await getSettings()).appName;
  const r = b.channel === 'telegram'
    ? await sendTelegram(b.target, `<b>Test from ${app}</b>\nHello ${user.name}, Telegram alerts are working.`, 'Test')
    : await sendEmail(b.target, `Test from ${app}`, `<p>Hello ${user.name}, email alerts are working.</p>`);
  return r;
});
