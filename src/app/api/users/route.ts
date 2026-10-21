import { route, readJson } from '@/lib/http';
import { UserSchema } from '@/lib/schemas';
import { listApprovers, listUsers, saveUser } from '@/lib/users';
import { can } from '@/lib/http';

/** Everyone gets the approver list (for the approver picker); the full list is for people who manage users, funds or company reports. */
export const GET = route(async ({ user }) => {
  const approvers = await listApprovers();
  const full = can(user, 'user.manage') || can(user, 'petty.manage') || can(user, 'report.view_all');
  return { approvers, users: full ? await listUsers() : [] };
});
export const POST = route(async ({ req }) => ({ user: await saveUser(await readJson(req, UserSchema)) }), { perm: 'user.manage' });
