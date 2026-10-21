import { route, readJson } from '@/lib/http';
import { TxnSchema } from '@/lib/schemas';
import { addTxn } from '@/lib/petty';

export const POST = route<{ id: string }>(async ({ req, user, params }) => ({ fund: await addTxn(user, params.id, await readJson(req, TxnSchema)) }));
