import { route } from '@/lib/http';
import { projectXlsx } from '@/lib/projects';
import { rangeOf } from '../range';

export const GET = route<{ id: string }>(async ({ req, user, params }) => {
  const { buffer, filename } = await projectXlsx(user, params.id, rangeOf(req));
  return new Response(new Uint8Array(buffer), { headers: {
    'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'content-disposition': `attachment; filename="${filename}"`,
  } });
});
