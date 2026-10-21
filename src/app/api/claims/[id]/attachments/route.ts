import { route, HttpError } from '@/lib/http';
import { addAttachment } from '@/lib/claims';

export const POST = route<{ id: string }>(async ({ req, user, params }) => {
  const form = await req.formData().catch(() => { throw new HttpError(400, 'bad_form', 'Upload failed. Try again.'); });
  const files = form.getAll('file').filter((f): f is File => typeof f !== 'string');
  if (!files.length) throw new HttpError(400, 'no_file', 'Choose a file.');
  const out = [];
  for (const f of files) out.push(await addAttachment(user, params.id, f));
  return { attachments: out };
});
