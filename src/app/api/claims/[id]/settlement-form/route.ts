import { route } from '@/lib/http';
import { pdfResponse } from '@/lib/pdfResponse';
import { settlementFormPdf } from '@/lib/settlementForm';

/** The printed Advance Settlement Form, from a cash advance or the claim that settles it. */
export const GET = route<{ id: string }>(async ({ req, user, params }) => {
  const { bytes, filename } = await settlementFormPdf(user, params.id);
  return pdfResponse(req, bytes, filename);
});
