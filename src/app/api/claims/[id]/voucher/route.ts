import { route } from '@/lib/http';
import { pdfResponse } from '@/lib/pdfResponse';
import { voucherPdf } from '@/lib/voucher';

/** The printed debit voucher for a claim, advance or cash book line. Same access as opening the claim. */
export const GET = route<{ id: string }>(async ({ req, user, params }) => {
  const { bytes, filename } = await voucherPdf(user, params.id);
  return pdfResponse(req, bytes, filename);
});
