import { route, HttpError } from '@/lib/http';
import { one, q } from '@/lib/db';

/* The signed-in person's signature image, used on claim forms (as claimant, approver or payer).
   PNG or JPG only (a PNG with a transparent background looks best). */
const OK = /^image\/(png|jpeg)$/;

export const GET = route(async ({ user }) => {
  const a = await one<{ mime: string; data: Buffer }>(`SELECT mime, data FROM assets WHERE key = $1`, [`sig:${user.id}`]);
  if (!a) throw new HttpError(404, 'none', 'No signature yet.');
  return new Response(new Uint8Array(a.data), { headers: { 'content-type': a.mime, 'cache-control': 'private, no-store' } });
});

export const POST = route(async ({ req, user }) => {
  const form = await req.formData().catch(() => { throw new HttpError(400, 'bad_form', 'Upload failed. Try again.'); });
  const f = form.get('file');
  if (!f || typeof f === 'string') throw new HttpError(400, 'no_file', 'Choose an image.');
  if (!OK.test(f.type)) throw new HttpError(400, 'bad_type', 'Use a PNG or JPG image of your signature.');
  if (f.size > 500 * 1024) throw new HttpError(413, 'too_big', 'The signature image can be up to 500 KB.');
  await q(`INSERT INTO assets (key, mime, data) VALUES ($1, $2, $3) ON CONFLICT (key) DO UPDATE SET mime = EXCLUDED.mime, data = EXCLUDED.data, updated_at = now()`,
    [`sig:${user.id}`, f.type, Buffer.from(await f.arrayBuffer())]);
  return { ok: true };
});

export const DELETE = route(async ({ user }) => { await q('DELETE FROM assets WHERE key = $1', [`sig:${user.id}`]); return { ok: true }; });
