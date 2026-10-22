import { z } from 'zod';
import { route, readJson } from '@/lib/http';
import { createRole, listRoles } from '@/lib/roles';
import { PERMISSIONS } from '@/lib/perms';

export const RoleBody = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().max(200).default(''),
  permissions: z.array(z.string().max(40)).max(50),
});

export const GET = route(async () => ({ roles: await listRoles(), permissions: PERMISSIONS }), { perm: ['user.manage', 'role.manage', 'settings.manage'] });
export const POST = route(async ({ req }) => {
  const key = await createRole(await readJson(req, RoleBody));
  return { key, roles: await listRoles() };
}, { perm: 'role.manage' });
