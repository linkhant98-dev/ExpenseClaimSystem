import { route, readJson } from '@/lib/http';
import { CashExpenseSchema } from '@/lib/schemas';
import { cashbook, recordCashExpense } from '@/lib/cashbook';

type P = { id: string };
export const GET = route<P>(async ({ req, user, params }) => cashbook(user, params.id, new URL(req.url).searchParams.get('month') || new Date().toISOString().slice(0, 7)));
export const POST = route<P>(async ({ req, user, params }) => ({ id: await recordCashExpense(user, params.id, await readJson(req, CashExpenseSchema)) }));
