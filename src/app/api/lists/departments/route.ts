import { z } from 'zod';
import { route, readJson } from '@/lib/http';
import { listDepartments, saveDepartment } from '@/lib/lists';

export const DeptBody = z.object({ name: z.string().trim().min(1).max(80), active: z.boolean().default(true) });
export const GET = route(async ({ req }) => ({ departments: await listDepartments(new URL(req.url).searchParams.get('all') === '1') }));
export const POST = route(async ({ req }) => { await saveDepartment(await readJson(req, DeptBody)); return { departments: await listDepartments() }; }, { perm: 'user.manage' });
