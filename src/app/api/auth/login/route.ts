import { z } from 'zod';
import { route, readJson } from '@/lib/http';
import { login, currentUser } from '@/lib/auth';

const Body = z.object({ username: z.string().min(1).max(50), password: z.string().min(1).max(200), remember: z.boolean().default(true) });

export const POST = route(async ({ req }) => {
  const b = await readJson(req, Body);
  await login(b.username, b.password, b.remember);
  return { ok: true, user: await currentUser() };
}, { auth: 'none' });
