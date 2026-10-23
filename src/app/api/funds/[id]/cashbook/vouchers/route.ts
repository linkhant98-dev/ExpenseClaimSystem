import { route } from '@/lib/http';
import { pdfResponse } from '@/lib/pdfResponse';
import { fundVouchersPdf } from '@/lib/voucher';

/** All the month's vouchers for a petty cash fund in one PDF. */
export const GET = route<{ id: string }>(async ({ req, user, params }) => {
  const { bytes, filename } = await fundVouchersPdf(user, params.id, new URL(req.url).searchParams.get('month') || new Date().toISOString().slice(0, 7));
  return pdfResponse(req, bytes, filename);
});
