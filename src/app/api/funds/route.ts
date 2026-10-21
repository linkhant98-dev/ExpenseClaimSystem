import { route, readJson } from '@/lib/http';
import { FundSchema } from '@/lib/schemas';
import { listFunds, saveFund } from '@/lib/petty';

export const GET = route(async ({ req, user }) => ({ funds: await listFunds(user, new URL(req.url).searchParams.get('active') === '1') }));
export const POST = route(async ({ req, user }) => ({ fund: await saveFund(user, await readJson(req, FundSchema)) }), { roles: ['admin', 'finance'] });
