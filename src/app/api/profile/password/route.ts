import { z } from 'zod';
import { route, readJson } from '@/lib/http';
import { changePassword } from '@/lib/users';

const Body = z.object({ current: z.string().min(1).max(200), next: z.string().min(6).max(200) });
export const POST = route(async ({ req, user }) => {
  const b = await readJson(req, Body);
  await changePassword(user, b.current, b.next);
  return { ok: true };
});
