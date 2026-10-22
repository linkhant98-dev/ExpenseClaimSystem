import { route, readJson } from '@/lib/http';
import { listPayMethods, savePayMethod } from '@/lib/lists';
import { PayBody } from '../route';

export const PUT = route<{ key: string }>(async ({ req, params }) => { await savePayMethod(await readJson(req, PayBody), params.key); return { methods: await listPayMethods() }; }, { perm: 'settings.manage' });
