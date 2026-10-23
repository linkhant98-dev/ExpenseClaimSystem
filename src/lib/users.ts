import { randomBytes } from 'node:crypto';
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
  username: string; name: string; email: string; department: string; position?: string; role: Role; approverId: string | null;
  telegramChatId: string; active: boolean; password?: string;
}

export async function saveUser(b: UserIn, id?: string): Promise<PublicUser> {
  if (id && b.approverId === id) throw new HttpError(400, 'self_approver', 'A person cannot be their own approver.');
  const username = b.username.trim().toLowerCase();
  const vals = [username, b.name.trim(), b.email.trim(), b.department.trim(), b.role, b.approverId || null, b.telegramChatId.trim(), b.active, (b.position ?? '').trim()];
  if (!(await roleExists(b.role))) throw new HttpError(400, 'bad_role', 'That role does not exist.');
  return tx(async (db) => {
    // A department typed for someone joins the department list.
    if (b.department.trim()) await q('INSERT INTO departments (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [b.department.trim()], db);
    let uid = id;
    if (id) {
      if (b.role !== 'admin' || !b.active) {
        const admins = await one<{ n: number }>(`SELECT count(*)::int AS n FROM users WHERE role = 'admin' AND active AND id <> $1`, [id], db);
        const me = await one<UserRow>('SELECT role FROM users WHERE id = $1', [id], db);
        if (me?.role === 'admin' && admins!.n === 0) throw new HttpError(400, 'last_admin', 'Keep at least one active admin.');
      }
      const r = await one('UPDATE users SET username=$1, name=$2, email=$3, department=$4, role=$5, approver_id=$6, telegram_chat_id=$7, active=$8, position=$9 WHERE id=$10 RETURNING id', [...vals, id], db);
      if (!r) throw new HttpError(404, 'not_found', 'User not found.');
      if (b.password) await q('UPDATE users SET password_hash = $2, default_pw = true, failed_count = 0, locked_until = NULL WHERE id = $1', [id, await hashSecret(b.password)], db);
      if (!b.active) await q('DELETE FROM sessions WHERE user_id = $1', [id], db);
    } else {
      if (!b.password || b.password.length < 6) throw new HttpError(400, 'password', 'Give a starting password of at least 6 characters.');
      const r = await one<{ id: string }>(`INSERT INTO users (username, name, email, department, role, approver_id, telegram_chat_id, active, position, password_hash, default_pw)
                                           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true) RETURNING id`, [...vals, await hashSecret(b.password)], db);
      uid = r!.id;
    }
    return toPublicUser((await one<UserRow>(`${USER_SELECT} WHERE u.id = $1`, [uid], db))!);
  });
}

export interface ProfileIn { name: string; email: string; telegramChatId: string; notifyEmail: boolean; notifyTelegram: boolean; notifyPush: boolean; approverId: string | null }
export async function updateProfile(user: PublicUser, b: ProfileIn) {
  if (b.approverId === user.id) throw new HttpError(400, 'self_approver', 'You cannot be your own approver.');
  await q('UPDATE users SET name=$2, email=$3, telegram_chat_id=$4, notify_email=$5, notify_telegram=$6, approver_id=$7, notify_push=$8 WHERE id=$1',
    [user.id, b.name.trim(), b.email.trim(), b.telegramChatId.trim(), b.notifyEmail, b.notifyTelegram, b.approverId || null, b.notifyPush]);
}

export async function changePassword(user: PublicUser, current: string, next: string) {
  const r = await one<UserRow>('SELECT password_hash FROM users WHERE id = $1', [user.id]);
  if (!r || !(await checkSecret(current, r.password_hash))) throw new HttpError(400, 'bad_password', 'Your current password is wrong.');
  if (next.length < 6) throw new HttpError(400, 'short', 'Use at least 6 characters.');
  await q('UPDATE users SET password_hash = $2, default_pw = false WHERE id = $1', [user.id, await hashSecret(next)]);
  await endOtherSessions(user.id);
}

export async function listCategories(all = false) {
  return (await q(`SELECT id, name, group_name, yearly_budget, active, sort FROM categories ${all ? '' : 'WHERE active'} ORDER BY sort, name`))
    .map((r) => ({ id: r.id as string, name: r.name as string, group: (r.group_name || r.name) as string, yearlyBudget: r.yearly_budget as number | null, active: r.active as boolean, sort: r.sort as number }));
}

export async function saveCategory(b: { name: string; group: string; yearlyBudget: number | null; active: boolean }, id?: string) {
  const group = b.group.trim() || b.name.trim();
  if (id) {
    const r = await one('UPDATE categories SET name=$2, yearly_budget=$3, active=$4, group_name=$5 WHERE id=$1 RETURNING id', [id, b.name.trim(), b.yearlyBudget, b.active, group]);
    if (!r) throw new HttpError(404, 'not_found', 'Category not found.');
  } else {
    await q('INSERT INTO categories (name, yearly_budget, active, group_name, sort) VALUES ($1,$2,$3,$4,(SELECT COALESCE(max(sort),0)+1 FROM categories))', [b.name.trim(), b.yearlyBudget, b.active, group]);
  }
}

/** "Delete my account" (App Store guideline 5.1.1(v), Google Play account deletion).
 *  Personal details are erased and sign-in is removed for good. Submitted and paid claims stay, as accounting records
 *  the company must keep, but they no longer link to a profile with contact details. */
export async function deleteOwnAccount(user: PublicUser, password: string) {
  const r = await one<UserRow>('SELECT password_hash FROM users WHERE id = $1', [user.id]);
  if (!r || !(await checkSecret(password, r.password_hash))) throw new HttpError(400, 'bad_password', 'Your password is wrong.');
  await tx(async (db) => {
    if (user.role === 'admin') {
      const others = await one<{ n: number }>(`SELECT count(*)::int AS n FROM users WHERE role = 'admin' AND active AND id <> $1`, [user.id], db);
      if (!others!.n) throw new HttpError(400, 'last_admin', 'You are the only admin. Make someone else an admin before deleting your account.');
    }
    // Their unfinished work: drafts are removed, claims waiting for approval are cancelled.
    await q(`DELETE FROM claims WHERE user_id = $1 AND status = 'draft'`, [user.id], db);
    await q(`UPDATE claims SET status = 'cancelled', updated_at = now() WHERE user_id = $1 AND status = 'submitted'`, [user.id], db);
    // Claims waiting for them as approver go to the approval team; funds they held lose their custodian.
    await q(`UPDATE claims SET approver_id = NULL WHERE approver_id = $1 AND status = 'submitted'`, [user.id], db);
    await q('UPDATE users SET approver_id = NULL WHERE approver_id = $1', [user.id], db);
    await q('UPDATE petty_funds SET custodian_id = NULL WHERE custodian_id = $1', [user.id], db);
    await q(`UPDATE users SET username = 'deleted-' || substr(id::text, 1, 8), name = 'Deleted user', email = '', department = '', telegram_chat_id = '',
               notify_email = false, notify_telegram = false, notify_push = false, approver_id = NULL, active = false, deleted_at = now(),
               password_hash = $2 WHERE id = $1`, [user.id, await hashSecret(randomBytes(24).toString('hex'))], db);
    await q('DELETE FROM sessions WHERE user_id = $1', [user.id], db);
    await q('DELETE FROM push_tokens WHERE user_id = $1', [user.id], db);
    await q('DELETE FROM assets WHERE key = $1', [`sig:${user.id}`], db);
  });
}
