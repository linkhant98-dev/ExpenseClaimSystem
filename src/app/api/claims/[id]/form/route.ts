import { route } from '@/lib/http';
import { claimFormPdf } from '@/lib/claimForm';

/** Printable claim / advance form (PDF) with signatures. Same access as opening the claim. */
export const GET = route<{ id: string }>(async ({ req, user, params }) => {
  const { bytes, filename } = await claimFormPdf(user, params.id);
  const inline = new URL(req.url).searchParams.get('inline') === '1';
  return new Response(new Uint8Array(bytes), { headers: {
    'content-type': 'application/pdf', 'cache-control': 'private, no-store',
    'content-disposition': `${inline ? 'inline' : 'attachment'}; filename="${filename}"`,
  } });
});
