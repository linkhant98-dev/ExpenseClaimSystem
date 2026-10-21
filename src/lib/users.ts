import { one, q, tx } from './db';
import { HttpError } from './http';
import { endOtherSessions, hashSecret, checkSecret, toPublicUser, USER_SELECT, type UserRow } from './auth';
import { roleExists } from './roles';
import type { PublicUser, Role } from './types';

export async function listUsers() {
  return (await q<UserRow>(`${USER_SELECT} ORDER BY u.active DESC, u.name`)).map(toPublicUser);
}

/** People who can approve claims (for the approver picker). */
export async function listApprovers() {
  return (await q<UserRow>(`SELECT u.id, u.name, u.role, u.department, r.name AS role_name FROM users u LEFT JOIN roles r ON r.key = u.role
                              WHERE u.active AND (u.role = 'admin' OR 'claim.approve' = ANY(r.permissions)) ORDER BY u.name`))
    .map((r) => ({ id: r.id as string, name: r.name as string, role: r.role as Role, roleName: (r.role_name || r.role) as string, department: r.department as string }));
}

export interface UserIn {
  username: string; name: string; email: string; department: string; role: Role; approverId: string | null;
  telegramChatId: string; active: boolean; password?: string;
}

export async function saveUser(b: UserIn, id?: string): Promise<PublicUser> {
  if (id && b.approverId === id) throw new HttpError(400, 'self_approver', 'A person cannot be their own approver.');
  const username = b.username.trim().toLowerCase();
  const vals = [username, b.name.trim(), b.email.trim(), b.department.trim(), b.role, b.approverId || null, b.telegramChatId.trim(), b.active];
  if (!(await roleExists(b.role))) throw new HttpError(400, 'bad_role', 'That role does not exist.');
  return tx(async (db) => {
    let uid = id;
    if (id) {
      if (b.role !== 'admin' || !b.active) {
        const admins = await one<{ n: number }>(`SELECT count(*)::int AS n FROM users WHERE role = 'admin' AND active AND id <> $1`, [id], db);
        const me = await one<UserRow>('SELECT role FROM users WHERE id = $1', [id], db);
        if (me?.role === 'admin' && admins!.n === 0) throw new HttpError(400, 'last_admin', 'Keep at least one active admin.');
      }
      const r = await one('UPDATE users SET username=$1, name=$2, email=$3, department=$4, role=$5, approver_id=$6, telegram_chat_id=$7, active=$8 WHERE id=$9 RETURNING id', [...vals, id], db);
      if (!r) throw new HttpError(404, 'not_found', 'User not found.');
      if (b.password) await q('UPDATE users SET password_hash = $2, default_pw = true, failed_count = 0, locked_until = NULL WHERE id = $1', [id, await hashSecret(b.password)], db);
      if (!b.active) await q('DELETE FROM sessions WHERE user_id = $1', [id], db);
    } else {
      if (!b.password || b.password.length < 6) throw new HttpError(400, 'password', 'Give a starting password of at least 6 characters.');
      const r = await one<{ id: string }>(`INSERT INTO users (username, name, email, department, role, approver_id, telegram_chat_id, active, password_hash, default_pw)
                                           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true) RETURNING id`, [...vals, await hashSecret(b.password)], db);
      uid = r!.id;
    }
    return toPublicUser((await one<UserRow>(`${USER_SELECT} WHERE u.id = $1`, [uid], db))!);
  });
}

export interface ProfileIn { name: string; email: string; telegramChatId: string; notifyEmail: boolean; notifyTelegram: boolean; approverId: string | null }
export async function updateProfile(user: PublicUser, b: ProfileIn) {
  if (b.approverId === user.id) throw new HttpError(400, 'self_approver', 'You cannot be your own approver.');
  await q('UPDATE users SET name=$2, email=$3, telegram_chat_id=$4, notify_email=$5, notify_telegram=$6, approver_id=$7 WHERE id=$1',
    [user.id, b.name.trim(), b.email.trim(), b.telegramChatId.trim(), b.notifyEmail, b.notifyTelegram, b.approverId || null]);
}

export async function changePassword(user: PublicUser, current: string, next: string) {
  const r = await one<UserRow>('SELECT password_hash FROM users WHERE id = $1', [user.id]);
  if (!r || !(await checkSecret(current, r.password_hash))) throw new HttpError(400, 'bad_password', 'Your current password is wrong.');
  if (next.length < 6) throw new HttpError(400, 'short', 'Use at least 6 characters.');
  await q('UPDATE users SET password_hash = $2, default_pw = false WHERE id = $1', [user.id, await hashSecret(next)]);
  await endOtherSessions(user.id);
}

export async function listCategories(all = false) {
  return (await q(`SELECT id, name, yearly_budget, active, sort FROM categories ${all ? '' : 'WHERE active'} ORDER BY sort, name`))
    .map((r) => ({ id: r.id as string, name: r.name as string, yearlyBudget: r.yearly_budget as number | null, active: r.active as boolean, sort: r.sort as number }));
}

export async function saveCategory(b: { name: string; yearlyBudget: number | null; active: boolean }, id?: string) {
  if (id) {
    const r = await one('UPDATE categories SET name=$2, yearly_budget=$3, active=$4 WHERE id=$1 RETURNING id', [id, b.name.trim(), b.yearlyBudget, b.active]);
    if (!r) throw new HttpError(404, 'not_found', 'Category not found.');
  } else {
    await q('INSERT INTO categories (name, yearly_budget, active, sort) VALUES ($1,$2,$3,(SELECT COALESCE(max(sort),0)+1 FROM categories))', [b.name.trim(), b.yearlyBudget, b.active]);
  }
}
