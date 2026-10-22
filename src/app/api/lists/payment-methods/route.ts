import { z } from 'zod';
import { route, readJson } from '@/lib/http';
import { listPayMethods, savePayMethod } from '@/lib/lists';

export const PayBody = z.object({ name: z.string().trim().min(1).max(60), refLabel: z.string().trim().max(40).default('Reference'), active: z.boolean().default(true) });
export const GET = route(async ({ req }) => ({ methods: await listPayMethods(new URL(req.url).searchParams.get('all') === '1') }));
export const POST = route(async ({ req }) => { await savePayMethod(await readJson(req, PayBody)); return { methods: await listPayMethods() }; }, { perm: 'settings.manage' });
