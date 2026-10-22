import { route, readJson } from '@/lib/http';
import { deleteRule, listRules, saveRule } from '@/lib/approvals';
import { RuleBody } from '../route';

type P = { id: string };
export const PUT = route<P>(async ({ req, params }) => { await saveRule(await readJson(req, RuleBody), params.id); return { rules: await listRules() }; }, { perm: 'settings.manage' });
export const DELETE = route<P>(async ({ params }) => { await deleteRule(params.id); return { rules: await listRules() }; }, { perm: 'settings.manage' });
