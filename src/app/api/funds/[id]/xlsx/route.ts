import { route, HttpError } from '@/lib/http';
import { canSeeFund, getFund, ledger } from '@/lib/petty';
import { ledgerXlsx } from '@/lib/reports';
import { getSettings } from '@/lib/settings';

export const GET = route<{ id: string }>(async ({ req, user, params }) => {
  const fund = await getFund(params.id);
  if (!canSeeFund(user, fund)) throw new HttpError(403, 'forbidden', 'You cannot open this fund.');
  const sp = new URL(req.url).searchParams;
  const l = await ledger(params.id, sp.get('from') || undefined, sp.get('to') || undefined);
  const buf = await ledgerXlsx(fund.name, (await getSettings()).currency, l.txns, l.opening);
  return new Response(new Uint8Array(buf), { headers: {
    'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'content-disposition': `attachment; filename="petty-cash-${fund.name.replace(/[^\w-]+/g, '-')}.xlsx"`,
  } });
});
