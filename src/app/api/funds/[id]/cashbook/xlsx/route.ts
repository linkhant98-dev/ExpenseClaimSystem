import { route } from '@/lib/http';
import { cashbookXlsx } from '@/lib/cashbook';

export const GET = route<{ id: string }>(async ({ req, user, params }) => {
  const { buffer, filename } = await cashbookXlsx(user, params.id, new URL(req.url).searchParams.get('month') || new Date().toISOString().slice(0, 7));
  return new Response(new Uint8Array(buffer), { headers: {
    'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'content-disposition': `attachment; filename="${filename}"`,
  } });
});
