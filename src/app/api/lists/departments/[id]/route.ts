import { route, readJson } from '@/lib/http';
import { listDepartments, saveDepartment } from '@/lib/lists';
import { DeptBody } from '../route';

export const PUT = route<{ id: string }>(async ({ req, params }) => { await saveDepartment(await readJson(req, DeptBody), params.id); return { departments: await listDepartments() }; }, { perm: 'user.manage' });
