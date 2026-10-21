import { route, readJson } from '@/lib/http';
import { UserSchema } from '@/lib/schemas';
import { saveUser } from '@/lib/users';

export const PUT = route<{ id: string }>(async ({ req, params }) => ({ user: await saveUser(await readJson(req, UserSchema), params.id) }), { perm: 'user.manage' });
