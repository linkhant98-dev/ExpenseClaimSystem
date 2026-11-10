import { z } from 'zod';
import { route, readJson } from '@/lib/http';
import { listRules, saveRule } from '@/lib/approvals';

export const RuleBody = z.object({
  minAmount: z.number().min(0).max(1e11),
  kind: z.enum(['team', 'role', 'user']),
  roleKey: z.string().max(60).nullable().default(null),
  userId: z.string().uuid().nullable().default(null),
  label: z.string().max(60).default(''),
  appliesTo: z.enum(['all', 'claim', 'advance']).default('all'),
});
export const GET = route(async () => ({ rules: await listRules() }), { perm: 'settings.manage' });
export const POST = route(async ({ req }) => { await saveRule(await readJson(req, RuleBody)); return { rules: await listRules() }; }, { perm: 'settings.manage' });
