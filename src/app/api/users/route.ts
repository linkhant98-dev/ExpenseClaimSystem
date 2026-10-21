import { route, readJson } from '@/lib/http';
import { UserSchema } from '@/lib/schemas';
import { listApprovers, listUsers, saveUser } from '@/lib/users';

/** Admin and finance see everyone; others get the approver list (for the approver picker). */
export const GET = route(async ({ user }) => {
  const approvers = await listApprovers();
  return { approvers, users: user.role === 'admin' || user.role === 'finance' ? await listUsers() : [] };
});
export const POST = route(async ({ req }) => ({ user: await saveUser(await readJson(req, UserSchema)) }), { roles: ['admin'] });
