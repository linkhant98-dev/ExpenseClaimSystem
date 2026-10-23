import { route, readJson } from '@/lib/http';
import { AdvanceSchema } from '@/lib/schemas';
import { getClaimFull, updateAdvance } from '@/lib/claims';

export const PUT = route<{ id: string }>(async ({ req, user, params }) => {
  await updateAdvance(user, params.id, await readJson(req, AdvanceSchema));
  return getClaimFull(params.id, user);
});
