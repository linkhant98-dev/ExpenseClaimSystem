import { z } from 'zod';
import { route, readJson } from '@/lib/http';
import { registerToken, unregisterToken } from '@/lib/push';

const Body = z.object({ token: z.string().trim().min(10).max(4096), platform: z.enum(['ios', 'android']) });

/** The iOS/Android app registers its push token after sign-in, and removes it on sign-out. */
export const POST = route(async ({ req, user }) => { const b = await readJson(req, Body); await registerToken(user.id, b.token, b.platform); return { ok: true }; });
export const DELETE = route(async ({ req, user }) => { const b = await readJson(req, Body.pick({ token: true })); await unregisterToken(user.id, b.token); return { ok: true }; });
