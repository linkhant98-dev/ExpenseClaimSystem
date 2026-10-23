import { route, readJson } from '@/lib/http';
import { AdvanceSchema } from '@/lib/schemas';
import { createAdvance } from '@/lib/claims';

/** Request a cash advance. Approval, disbursement and history use the claim actions (/api/claims/[id]/action). */
export const POST = route(async ({ req, user }) => ({ id: await createAdvance(user, await readJson(req, AdvanceSchema)) }));
