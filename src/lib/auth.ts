import { cookies } from 'next/headers';
import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { one, q, type Db } from './db';
import { ready } from './bootstrap';
import { HttpError } from './http';
import type { PublicUser } from './types';
import { permsFor } from './perms';

export const SESSION_COOKIE = 'ec_session';
const LONG_DAYS = 30;
const SHORT_HOURS = 12;
const MAX_TRIES = 5;
const LOCK_SECONDS = 60;

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/* eslint-disable @typescript-eslint/no-explicit-any */
export type UserRow = Record<string, any>;

export const USER_SELECT = `SELECT u.*, a.name AS approver_name, r.name AS role_name, r.permissions, EXISTS (SELECT 1 FROM assets sg WHERE sg.key = 'sig:' || u.id) AS has_signature FROM users u LEFT JOIN users a ON a.id = u.approver_id LEFT JOIN roles r ON r.key = u.role`;

export function toPublicUser(r: UserRow): PublicUser {
  return {
    id: r.id, username: r.username, name: r.name, email: r.email, department: r.department, position: r.position || '', role: r.role, roleName: r.role_name || r.role, permissions: permsFor(r.role, r.permissions),
    approverId: r.approver_id, approverName: r.approver_name || '', telegramChatId: r.telegram_chat_id,
    notifyEmail: r.notify_email, notifyTelegram: r.notify_telegram, notifyPush: r.notify_push ?? true, defaultPw: r.default_pw, active: r.active,
    lastLoginAt: r.last_login_at ? new Date(r.last_login_at).toISOString() : null,
    hasSignature: !!r.has_signature,
  };
}

export const hashSecret = (s: string) => bcrypt.hash(s, 10);
export const checkSecret = (s: string, hash: string) => bcrypt.compare(s, hash);
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

/** Signs in: 5 wrong passwords lock the account for a minute. */
export async function login(username: string, password: string, remember: boolean) {
  const u = await one<UserRow>('SELECT * FROM users WHERE username = $1 AND active', [username.trim().toLowerCase()]);
  if (!u) { await bcrypt.compare(password, DUMMY_HASH); throw new HttpError(401, 'bad_login', 'Wrong username or password.'); }
  const t = await one<{ n: number; locked_until: Date | null }>(
    `UPDATE users SET failed_count = CASE WHEN locked_until IS NOT NULL AND locked_until <= now() THEN 1 ELSE failed_count + 1 END,
            locked_until = CASE WHEN locked_until IS NOT NULL AND locked_until <= now() THEN NULL ELSE locked_until END
      WHERE id = $1 RETURNING failed_count AS n, locked_until`, [u.id]);
  if (t?.locked_until || (t && t.n > MAX_TRIES)) throw new HttpError(429, 'locked', 'Too many tries. Wait a minute and try again.');
  if (!(await checkSecret(password, u.password_hash))) {
    await q(`UPDATE users SET locked_until = now() + make_interval(secs => $2) WHERE id = $1 AND failed_count >= $3 AND locked_until IS NULL`, [u.id, LOCK_SECONDS, MAX_TRIES]);
    throw new HttpError(401, 'bad_login', 'Wrong username or password.');
  }
  await q('UPDATE users SET failed_count = 0, locked_until = NULL, last_login_at = now() WHERE id = $1', [u.id]);
  await createSession(u.id, remember);
}

const cookieSecure = () => process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false';

export async function createSession(userId: string, remember: boolean) {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + (remember ? LONG_DAYS * 864e5 : SHORT_HOURS * 3600e3));
  await q('INSERT INTO sessions (id, user_id, expires_at) VALUES ($1, $2, $3)', [sha256(token), userId, expires]);
  await q('DELETE FROM sessions WHERE expires_at < now()');
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: cookieSecure(), path: '/', ...(remember ? { expires } : {}) });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await q('DELETE FROM sessions WHERE id = $1', [sha256(token)]);
  jar.delete(SESSION_COOKIE);
}

export async function endOtherSessions(userId: string, db?: Db) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  await q('DELETE FROM sessions WHERE user_id = $1 AND id <> $2', [userId, token ? sha256(token) : ''], db);
}

export async function currentUser(): Promise<PublicUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  await ready();
  const r = await one<UserRow>(
    `SELECT u.*, a.name AS approver_name, r.name AS role_name, r.permissions, EXISTS (SELECT 1 FROM assets sg WHERE sg.key = 'sig:' || u.id) AS has_signature FROM sessions s JOIN users u ON u.id = s.user_id
       LEFT JOIN users a ON a.id = u.approver_id LEFT JOIN roles r ON r.key = u.role
      WHERE s.id = $1 AND s.expires_at > now() AND u.active`, [sha256(token)]);
  return r ? toPublicUser(r) : null;
}
