/* Telegram and email alerts. Sending never fails the request: errors go to notify_log. */
import { createHmac } from 'node:crypto';
import nodemailer from 'nodemailer';
import { pushTo } from './push';
import { q } from './db';
import { getSettings } from './settings';
import { appUrlFrom, getConfig, type Config } from './config';

export interface Recipient { id?: string; name: string; email: string; telegramChatId: string; notifyEmail: boolean; notifyTelegram: boolean; notifyPush?: boolean }

/** Recipients from users rows (id, name, email, telegram_chat_id, notify_*). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const toRecipient = (r: Record<string, any>): Recipient => ({ id: r.id, name: r.name, email: r.email, telegramChatId: r.telegram_chat_id, notifyEmail: r.notify_email, notifyTelegram: r.notify_telegram, notifyPush: r.notify_push });
export const RECIPIENT_COLS = 'id, name, email, telegram_chat_id, notify_email, notify_telegram, notify_push';

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));

/** The app's public address, for links in alerts (Settings → Integrations, then APP_URL, then the Vercel address). */
export const appUrl = async () => appUrlFrom(await getConfig());

export const telegramReady = (c: Config) => !!c.TELEGRAM_BOT_TOKEN;
export const emailReady = (c: Config) => !!(c.RESEND_API_KEY || c.SMTP_HOST);
export const emailVia = (c: Config) => (c.RESEND_API_KEY ? 'Resend' : c.SMTP_HOST ? 'SMTP' : '');

async function log(channel: string, target: string, subject: string, ok: boolean, error = '') {
  try { await q('INSERT INTO notify_log (channel, target, subject, ok, error) VALUES ($1,$2,$3,$4,$5)', [channel, target, subject.slice(0, 200), ok, error.slice(0, 500)]); }
  catch { /* logging must never break anything */ }
}

export async function sendTelegram(chatId: string, html: string, subject = ''): Promise<{ ok: boolean; error?: string }> {
  const token = (await getConfig()).TELEGRAM_BOT_TOKEN;
  if (!token || !chatId) return { ok: false, error: 'Telegram is not set up' };
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: html, parse_mode: 'HTML', disable_web_page_preview: true }),
      signal: AbortSignal.timeout(8000),
    });
    const j = await r.json().catch(() => ({})) as { ok?: boolean; description?: string };
    await log('telegram', chatId, subject, !!j.ok, j.description || '');
    return j.ok ? { ok: true } : { ok: false, error: j.description || `HTTP ${r.status}` };
  } catch (e) {
    await log('telegram', chatId, subject, false, String(e));
    return { ok: false, error: String(e) };
  }
}

/** One SMTP connection per set of settings, rebuilt when an admin changes them. */
let transport: { key: string; t: nodemailer.Transporter } | null = null;
export async function sendEmail(to: string, subject: string, html: string): Promise<{ ok: boolean; error?: string }> {
  if (!to) return { ok: false, error: 'No email address' };
  const c = await getConfig();
  const from = c.MAIL_FROM || c.SMTP_USER || 'Expense Claims <onboarding@resend.dev>';
  try {
    if (c.RESEND_API_KEY) {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { authorization: `Bearer ${c.RESEND_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from, to: to.split(',').map((s) => s.trim()).filter(Boolean), subject, html }), signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
    } else if (c.SMTP_HOST) {
      const port = Number(c.SMTP_PORT || 465);
      const key = [c.SMTP_HOST, port, c.SMTP_USER, c.SMTP_PASS].join('|');
      if (transport?.key !== key) transport = { key, t: nodemailer.createTransport({ host: c.SMTP_HOST, port, secure: port === 465, auth: c.SMTP_USER ? { user: c.SMTP_USER, pass: c.SMTP_PASS } : undefined }) };
      await transport.t.sendMail({ from, to, subject, html });
    } else {
      return { ok: false, error: 'Email is not set up' };
    }
    await log('email', to, subject, true);
    return { ok: true };
  } catch (e) {
    await log('email', to, subject, false, String(e));
    return { ok: false, error: String(e) };
  }
}

export interface Alert {
  title: string;
  lines: [string, string][];
  link?: string;
  linkLabel?: string;
}

function telegramText(a: Alert) {
  return [`<b>${esc(a.title)}</b>`, ...a.lines.map(([k, v]) => `${esc(k)}: <b>${esc(v)}</b>`), a.link ? `\n<a href="${a.link}">${esc(a.linkLabel || 'Open')}</a>` : ''].join('\n');
}

function emailHtml(a: Alert, company: string, appName: string, color: string) {
  const rows = a.lines.map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#596579">${esc(k)}</td><td style="padding:6px 0;font-weight:600;color:#111e2a">${esc(v)}</td></tr>`).join('');
  return `<div style="font-family:'Open Sans',-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #dce5df;border-top:4px solid ${color};border-radius:10px">
    <div style="font-size:12px;color:${color};font-weight:700;text-transform:uppercase;letter-spacing:.14em">${esc(company)} · ${esc(appName)}</div>
    <h2 style="margin:8px 0 16px;font-size:20px;color:#111e2a">${esc(a.title)}</h2>
    <table style="border-collapse:collapse;font-size:14px">${rows}</table>
    ${a.link ? `<p style="margin-top:20px"><a href="${a.link}" style="background:${color};color:#fff;padding:12px 20px;border-radius:7px;text-decoration:none;font-weight:600">${esc(a.linkLabel || 'Open')}</a></p>` : ''}
  </div>`;
}

/** Sends one alert to each person (by the channels they switched on) and, optionally, the company Telegram group / finance emails. */
export async function notify(people: Recipient[], a: Alert, opts: { group?: boolean; finance?: boolean } = {}) {
  const s = await getSettings();
  const tg = telegramText(a), html = emailHtml(a, s.companyName, s.appName, s.primaryColor), subject = `[${s.companyName}] ${a.title}`;
  const jobs: Promise<unknown>[] = [];
  const seenChat = new Set<string>(), seenMail = new Set<string>();
  for (const p of people) {
    if (p.notifyTelegram && p.telegramChatId && !seenChat.has(p.telegramChatId)) { seenChat.add(p.telegramChatId); jobs.push(sendTelegram(p.telegramChatId, tg, a.title)); }
    if (p.notifyEmail && p.email && !seenMail.has(p.email.toLowerCase())) { seenMail.add(p.email.toLowerCase()); jobs.push(sendEmail(p.email, subject, html)); }
  }
  if (opts.group && s.telegramGroupChatId && !seenChat.has(s.telegramGroupChatId)) jobs.push(sendTelegram(s.telegramGroupChatId, tg, a.title));
  if (opts.finance && s.financeEmails) {
    const extra = s.financeEmails.split(',').map((e) => e.trim()).filter((e) => e && !seenMail.has(e.toLowerCase()));
    if (extra.length) jobs.push(sendEmail(extra.join(','), subject, html));
  }
  // Phone notification: title plus the first two lines; tapping it opens the page inside the app.
  const pushIds = [...new Set(people.filter((p) => p.id && p.notifyPush !== false).map((p) => p.id!))];
  if (pushIds.length) {
    const body = a.lines.slice(0, 2).map(([k, v]) => `${k}: ${v}`).join(' · ');
    const base = await appUrl();
    jobs.push(pushTo(pushIds, a.title, body, a.link ? a.link.replace(base, '') || '/' : '/'));
  }
  await Promise.allSettled(jobs);
}

/** Recent chats that messaged the bot — helps people find their Telegram chat ID. */
export async function telegramRecentChats() {
  const token = (await getConfig()).TELEGRAM_BOT_TOKEN;
  if (!token) return { ok: false, error: 'Telegram bot token is not set (Settings → Integrations)', chats: [] as { id: string; name: string; type: string }[], bot: '' };
  const [me, up] = await Promise.all([
    fetch(`https://api.telegram.org/bot${token}/getMe`).then((r) => r.json()).catch(() => ({})),
    fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=100`).then((r) => r.json()).catch(() => ({})),
  ]) as [{ result?: { username?: string } }, { ok?: boolean; description?: string; result?: Array<Record<string, any>> }]; // eslint-disable-line @typescript-eslint/no-explicit-any
  const chats = new Map<string, { id: string; name: string; type: string }>();
  for (const u of up.result || []) {
    const c = (u.message || u.channel_post || u.my_chat_member || u.edited_message)?.chat;
    if (c) chats.set(String(c.id), { id: String(c.id), name: c.title || [c.first_name, c.last_name].filter(Boolean).join(' ') || c.username || '', type: c.type });
  }
  return { ok: !!up.ok, error: up.description || '', chats: [...chats.values()], bot: me.result?.username || '' };
}

/* "Connect Telegram": the person opens t.me/<bot>?start=<code>, presses Start, then we find that message and keep its chat ID.
   No webhook needed. The code is fixed per person and not guessable. */
export const telegramCode = (userId: string) =>
  createHmac('sha256', process.env.SESSION_SECRET || process.env.DATABASE_URL || 'ec').update(`tg:${userId}`).digest('hex').slice(0, 12);

export async function telegramLink(userId: string) {
  const r = await telegramRecentChats();
  if (!r.bot) return { ok: false, error: r.error || 'Telegram bot is not set up', url: '', chatId: '' };
  const code = telegramCode(userId);
  const token = (await getConfig()).TELEGRAM_BOT_TOKEN;
  const up = await fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=100`).then((x) => x.json()).catch(() => ({})) as { result?: Array<Record<string, any>> }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const hit = [...(up.result || [])].reverse().find((u) => typeof u.message?.text === 'string' && u.message.text.trim() === `/start ${code}`);
  return { ok: true, url: `https://t.me/${r.bot}?start=${code}`, chatId: hit ? String(hit.message.chat.id) : '' };
}
