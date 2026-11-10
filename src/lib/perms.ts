/* Permissions and the built-in roles. Shared by server and screens (no server imports here). */

export const PERMISSIONS = [
  { key: 'claim.create', group: 'Claims', label: 'Create & submit own claims' },
  { key: 'advance.request', group: 'Claims', label: 'Request cash advances', hint: 'Settled later with an expense claim' },
  { key: 'claim.view_all', group: 'Claims', label: "See everyone's claims" },
  { key: 'claim.approve', group: 'Approval', label: 'Approve claims assigned to them', hint: 'Can be picked as an approver' },
  { key: 'claim.approve_final', group: 'Approval', label: 'Team approvals & final approval', hint: 'Claims with no approver, and the second level of high-value claims' },
  { key: 'claim.approve_any', group: 'Approval', label: 'Approve any claim (override)' },
  { key: 'claim.pay', group: 'Payment', label: 'Pay claims & undo payments' },
  { key: 'petty.view', group: 'Petty cash', label: 'See all petty cash funds' },
  { key: 'petty.manage', group: 'Petty cash', label: 'Create funds, top up & adjust any fund' },
  { key: 'report.view_all', group: 'Reports', label: 'Company-wide dashboard & reports' },
  { key: 'category.manage', group: 'Administration', label: 'Manage expense categories & budgets' },
  { key: 'project.manage', group: 'Administration', label: 'Manage projects (project master)', hint: 'Add projects, budgets and managers; see every project' },
  { key: 'user.manage', group: 'Administration', label: 'Manage people & reset passwords' },
  { key: 'role.manage', group: 'Administration', label: 'Manage roles & permissions' },
  { key: 'settings.manage', group: 'Administration', label: 'Company settings & alerts' },
] as const;

export type Perm = (typeof PERMISSIONS)[number]['key'];
export const ALL_PERMS: Perm[] = PERMISSIONS.map((p) => p.key);
export const isPerm = (s: string): s is Perm => (ALL_PERMS as string[]).includes(s);

export interface RoleDef { key: string; name: string; description: string; permissions: Perm[]; system: boolean; users?: number }

/** Built-in roles, created on first run. Admin always has every permission. */
export const DEFAULT_ROLES: RoleDef[] = [
  { key: 'admin', name: 'Admin', description: 'Everything, including people, roles and settings', system: true, permissions: ALL_PERMS },
  { key: 'finance', name: 'Finance', description: 'Final approval, payments, petty cash and company reports', system: true,
    permissions: ['claim.create', 'advance.request', 'claim.view_all', 'claim.approve', 'claim.approve_final', 'claim.pay', 'petty.view', 'petty.manage', 'report.view_all', 'category.manage', 'project.manage'] },
  { key: 'director', name: 'Director', description: 'Approves cash advances and large claims; sees company spending', system: true,
    permissions: ['claim.create', 'advance.request', 'claim.approve', 'claim.view_all', 'report.view_all'] },
  { key: 'approver', name: 'Approver', description: 'Submits claims and approves their team', system: true, permissions: ['claim.create', 'advance.request', 'claim.approve'] },
  { key: 'employee', name: 'Employee', description: 'Submits their own claims', system: true, permissions: ['claim.create', 'advance.request'] },
];

/** The permissions a person really has: admin always gets all of them. */
export const permsFor = (roleKey: string, stored: string[] | null | undefined): Perm[] =>
  roleKey === 'admin' ? ALL_PERMS : (stored || []).filter(isPerm);
