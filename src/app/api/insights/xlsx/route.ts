import { route } from '@/lib/http';
import { insightsXlsx } from '@/lib/insights';
import { readInsightFilter } from '../filter';

export const GET = route(async ({ req, user }) => {
  const { buffer, filename } = await insightsXlsx(user, readInsightFilter(req));
  return new Response(new Uint8Array(buffer), { headers: {
    'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'content-disposition': `attachment; filename="${filename}"`,
  } });
});
