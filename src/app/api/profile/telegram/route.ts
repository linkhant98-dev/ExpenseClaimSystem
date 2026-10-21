import { route } from '@/lib/http';
import { q } from '@/lib/db';
import { sendTelegram, telegramLink } from '@/lib/notify';

/** GET: the link to open; POST: look for the Start message and save the chat ID. */
export const GET = route(async ({ user }) => telegramLink(user.id));
export const POST = route(async ({ user }) => {
  const r = await telegramLink(user.id);
  if (r.chatId) {
    await q('UPDATE users SET telegram_chat_id = $2, notify_telegram = true WHERE id = $1', [user.id, r.chatId]);
    await sendTelegram(r.chatId, `<b>Connected</b>\nHi ${user.name}, you will get expense claim alerts here.`, 'Connected');
  }
  return r;
});
