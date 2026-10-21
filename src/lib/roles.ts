import { one, q } from './db';
import { HttpError } from './http';
import { isPerm, permsFor, type Perm, type RoleDef } from './perms';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

const rowToRole = (r: Row): RoleDef => ({
  key: r.key, name: r.name, description: r.description, system: r.system, permissions: permsFor(r.key, r.permissions), users: r.users ?? 0,
});

export async function listRoles() {
  const rows = await q<Row>(`SELECT r.*, (SELECT count(*)::int FROM users u WHERE u.role = r.key AND u.active) AS users FROM roles r
                              ORDER BY array_position(ARRAY['admin','finance','approver','employee'], r.key) NULLS LAST, r.name`);
  return rows.map(rowToRole);
}

export async function roleExists(key: string) {
  return !!(await one('SELECT 1 FROM roles WHERE key = $1', [key]));
}

const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'role';

export interface RoleIn { name: string; description: string; permissions: string[] }

export async function createRole(b: RoleIn) {
  const perms = b.permissions.filter(isPerm);
  let key = slug(b.name);
  for (let n = 2; await roleExists(key); n++) key = `${slug(b.name)}_${n}`;
  await q('INSERT INTO roles (key, name, description, permissions) VALUES ($1,$2,$3,$4)', [key, b.name.trim(), b.description.trim(), perms]);
  return key;
}

export async function updateRole(key: string, b: RoleIn) {
  // Admin keeps every permission, so nobody can lock themselves out.
  const perms: Perm[] = key === 'admin' ? [] : b.permissions.filter(isPerm);
  const r = await one(`UPDATE roles SET name = $2, description = $3, permissions = CASE WHEN key = 'admin' THEN permissions ELSE $4 END WHERE key = $1 RETURNING key`,
    [key, b.name.trim(), b.description.trim(), perms]);
  if (!r) throw new HttpError(404, 'not_found', 'Role not found.');
}

export async function deleteRole(key: string) {
  const r = await one<Row>('SELECT system, (SELECT count(*)::int FROM users WHERE role = $1) AS n FROM roles WHERE key = $1', [key]);
  if (!r) throw new HttpError(404, 'not_found', 'Role not found.');
  if (r.system) throw new HttpError(400, 'system_role', 'Built-in roles cannot be deleted. You can change their permissions instead.');
  if (r.n > 0) throw new HttpError(409, 'in_use', `${r.n} person(s) still have this role. Give them another role first.`);
  await q('DELETE FROM roles WHERE key = $1', [key]);
}
