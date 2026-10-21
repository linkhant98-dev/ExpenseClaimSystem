import { route, readJson, HttpError } from '@/lib/http';
import { FundSchema } from '@/lib/schemas';
import { canUseFund, getFund, ledger, saveFund } from '@/lib/petty';

type P = { id: string };
export const GET = route<P>(async ({ req, user, params }) => {
  const fund = await getFund(params.id);
  if (!canUseFund(user, fund)) throw new HttpError(403, 'forbidden', 'You cannot open this fund.');
  const sp = new URL(req.url).searchParams;
  return { fund, ...(await ledger(params.id, sp.get('from') || undefined, sp.get('to') || undefined)) };
});
export const PUT = route<P>(async ({ req, user, params }) => ({ fund: await saveFund(user, await readJson(req, FundSchema), params.id) }), { roles: ['admin', 'finance'] });
