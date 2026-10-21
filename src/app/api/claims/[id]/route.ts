import { route, readJson } from '@/lib/http';
import { ClaimSchema } from '@/lib/schemas';
import { deleteDraft, getClaimFull, updateClaim } from '@/lib/claims';

type P = { id: string };
export const GET = route<P>(async ({ user, params }) => getClaimFull(params.id, user));
export const PUT = route<P>(async ({ req, user, params }) => {
  await updateClaim(user, params.id, await readJson(req, ClaimSchema));
  return getClaimFull(params.id, user);
});
export const DELETE = route<P>(async ({ user, params }) => { await deleteDraft(user, params.id); return { ok: true }; });
