import { route } from '@/lib/http';
import { deleteAttachment, getAttachment } from '@/lib/claims';

type P = { id: string };
export const GET = route<P>(async ({ req, user, params }) => {
  const a = await getAttachment(user, params.id);
  const dl = new URL(req.url).searchParams.get('download') === '1';
  return new Response(new Uint8Array(a.data), {
    headers: {
      'content-type': a.mime,
      'content-disposition': `${dl ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(a.filename)}`,
      'cache-control': 'private, max-age=3600',
    },
  });
});
export const DELETE = route<P>(async ({ user, params }) => { await deleteAttachment(user, params.id); return { ok: true }; });
