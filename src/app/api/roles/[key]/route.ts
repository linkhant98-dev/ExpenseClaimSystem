import { route, readJson } from '@/lib/http';
import { deleteRole, listRoles, updateRole } from '@/lib/roles';
import { RoleBody } from '../route';

type P = { key: string };
export const PUT = route<P>(async ({ req, params }) => {
  await updateRole(params.key, await readJson(req, RoleBody));
  return { roles: await listRoles() };
}, { perm: 'role.manage' });
export const DELETE = route<P>(async ({ params }) => { await deleteRole(params.key); return { roles: await listRoles() }; }, { perm: 'role.manage' });
