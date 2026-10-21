import { route } from '@/lib/http';
import { reportXlsx } from '@/lib/reports';
import { readFilter } from '../filter';

export const GET = route(async ({ req, user }) => {
  const { buffer, filename } = await reportXlsx(user, readFilter(req));
  return new Response(new Uint8Array(buffer), { headers: {
    'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'content-disposition': `attachment; filename="${filename}"`,
  } });
});
