import { z } from 'zod';
import { cookies } from 'next/headers';
import { route, readJson } from '@/lib/http';
import { deleteOwnAccount } from '@/lib/users';
import { SESSION_COOKIE } from '@/lib/auth';

const Body = z.object({ password: z.string().min(1).max(200), confirm: z.literal('DELETE') });

export const POST = route(async ({ req, user }) => {
  const b = await readJson(req, Body);
  await deleteOwnAccount(user, b.password);
  (await cookies()).delete(SESSION_COOKIE);
  return { ok: true };
});
