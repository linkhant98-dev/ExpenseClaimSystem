import { route, readJson } from '@/lib/http';
import { ProfileSchema } from '@/lib/schemas';
import { updateProfile } from '@/lib/users';
import { currentUser } from '@/lib/auth';

export const PUT = route(async ({ req, user }) => {
  await updateProfile(user, await readJson(req, ProfileSchema));
  return { user: await currentUser() };
});
