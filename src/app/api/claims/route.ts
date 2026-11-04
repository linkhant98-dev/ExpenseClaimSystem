import { route, readJson } from '@/lib/http';
import { ClaimSchema } from '@/lib/schemas';
import { createClaim, listClaims, type ListFilter } from '@/lib/claims';

export const GET = route(async ({ req, user }) => {
  const sp = new URL(req.url).searchParams;
  const scope = (['mine', 'approvals', 'waiting', 'all'].includes(sp.get('scope') || '') ? sp.get('scope') : 'mine') as ListFilter['scope'];
  return {
    claims: await listClaims(user, {
      scope, kind: sp.get('kind') === 'advance' ? 'advance' : sp.get('kind') === 'claim' ? 'claim' : undefined, status: sp.get('status') || undefined, search: sp.get('q') || undefined, userId: sp.get('userId') || undefined,
      year: Number(sp.get('year')) || undefined, month: Number(sp.get('month')) || undefined,
    }),
  };
});

export const POST = route(async ({ req, user }) => ({ id: await createClaim(user, await readJson(req, ClaimSchema)) }));
