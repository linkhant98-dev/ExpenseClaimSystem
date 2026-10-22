import { route, HttpError } from '@/lib/http';
import { one, q } from '@/lib/db';
import { ready } from '@/lib/bootstrap';
import { saveSettings } from '@/lib/settings';
import { DEFAULT_LOGO } from '@/lib/theme';

/** The logo for everyone, including the sign-in and public pages (no sign-in needed). */
export async function GET(req: Request) {
  await ready();
  const a = await one<{ mime: string; data: Buffer }>(`SELECT mime, data FROM assets WHERE key = 'logo'`);
  if (!a) return Response.redirect(new URL(DEFAULT_LOGO, req.url), 302);
  return new Response(new Uint8Array(a.data), { headers: { 'content-type': a.mime, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } });
}

/* SVG is not accepted: an uploaded SVG could carry script. */
const OK = /^image\/(png|jpeg|webp)$/;
export const POST = route(async ({ req }) => {
  const form = await req.formData().catch(() => { throw new HttpError(400, 'bad_form', 'Upload failed. Try again.'); });
  const f = form.get('file');
  if (!f || typeof f === 'string') throw new HttpError(400, 'no_file', 'Choose an image.');
  if (!OK.test(f.type)) throw new HttpError(400, 'bad_type', 'Use a PNG, JPG or WEBP image (a PNG with a transparent background looks best).');
  if (f.size > 1024 * 1024) throw new HttpError(413, 'too_big', 'The logo can be up to 1 MB.');
  await q(`INSERT INTO assets (key, mime, data) VALUES ('logo', $1, $2) ON CONFLICT (key) DO UPDATE SET mime = EXCLUDED.mime, data = EXCLUDED.data, updated_at = now()`,
    [f.type, Buffer.from(await f.arrayBuffer())]);
  return { settings: await saveSettings({ logoVersion: Date.now() }) };
}, { perm: 'settings.manage' });

export const DELETE = route(async () => {
  await q(`DELETE FROM assets WHERE key = 'logo'`);
  return { settings: await saveSettings({ logoVersion: 0 }) };
}, { perm: 'settings.manage' });

export const dynamic = 'force-dynamic';
