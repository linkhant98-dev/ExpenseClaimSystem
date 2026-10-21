import { z } from 'zod';
import { route, readJson } from '@/lib/http';
import { sendEmail, sendTelegram } from '@/lib/notify';

const Body = z.object({ channel: z.enum(['telegram', 'email']), target: z.string().trim().min(1).max(200) });

/** Sends a test message. Anyone can test their own Telegram chat ID / email from their profile. */
export const POST = route(async ({ req, user }) => {
  const b = await readJson(req, Body);
  const r = b.channel === 'telegram'
    ? await sendTelegram(b.target, `<b>Test from Expense Claims</b>\nHello ${user.name}, Telegram alerts are working.`, 'Test')
    : await sendEmail(b.target, 'Test from Expense Claims', `<p>Hello ${user.name}, email alerts are working.</p>`);
  return r;
});
