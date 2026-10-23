import { route, readJson } from '@/lib/http';
import { CashExpenseSchema } from '@/lib/schemas';
import { deleteCashExpense, updateCashExpense } from '@/lib/cashbook';

type P = { id: string };
export const PUT = route<P>(async ({ req, user, params }) => { await updateCashExpense(user, params.id, await readJson(req, CashExpenseSchema)); return { ok: true }; });
export const DELETE = route<P>(async ({ req: _req, user, params }) => { await deleteCashExpense(user, params.id); return { ok: true }; });
