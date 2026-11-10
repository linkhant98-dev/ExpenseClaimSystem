/* Approval workflow (Settings → Approval workflow).
   Level 1 is always the approver chosen on the claim (or the approval team if none). Each rule adds a level for claims at or
   above its amount, approved by the approval team (anyone with "Team approvals & final approval"), everyone with a role, or one
   person. The levels are fixed when the claim is submitted, so changing the rules never moves claims already in progress.
   Each rule applies to expense claims, to cash advances (and the claims that settle them), or to both. */
import { one, q, type Db } from './db';
import { HttpError } from './http';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

export type StageKind = 'user' | 'role' | 'team';
/** selfOk: nobody but the requester can approve this level, and the company allows them to (Settings → Approval workflow). */
export interface Stage { kind: StageKind; userId?: string; roleKey?: string; label: string; selfOk?: boolean }
export type Flow = 'claim' | 'advance';
export type AppliesTo = Flow | 'all';
export interface Rule { id: string; minAmount: number; kind: StageKind; roleKey: string | null; userId: string | null; label: string; who: string; appliesTo: AppliesTo }

export const TEAM_LABEL = 'Approval team';

export async function listRules(db?: Db): Promise<Rule[]> {
  const rows = await q<Row>(`SELECT r.*, ro.name AS role_name, u.name AS user_name FROM approval_rules r
                              LEFT JOIN roles ro ON ro.key = r.role_key LEFT JOIN users u ON u.id = r.user_id
                             ORDER BY r.min_amount, r.created_at`, [], db);
  return rows.map((r) => ({
    id: r.id, minAmount: r.min_amount, kind: r.approver_type, roleKey: r.role_key, userId: r.user_id, label: r.label, appliesTo: r.applies_to || 'all',
    who: r.approver_type === 'user' ? r.user_name || 'Removed person' : r.approver_type === 'role' ? r.role_name || r.role_key : TEAM_LABEL,
  }));
}

export interface RuleIn { minAmount: number; kind: StageKind; roleKey: string | null; userId: string | null; label: string; appliesTo: AppliesTo }
export async function saveRule(b: RuleIn, id?: string) {
  if (b.kind === 'role' && !(b.roleKey && (await one('SELECT 1 FROM roles WHERE key = $1', [b.roleKey])))) throw new HttpError(400, 'bad_role', 'Choose a role.');
  if (b.kind === 'user') {
    const u = await one<Row>(`SELECT u.active, (u.role = 'admin' OR 'claim.approve' = ANY(r.permissions)) AS can FROM users u LEFT JOIN roles r ON r.key = u.role WHERE u.id = $1`, [b.userId]);
    if (!u?.active || !u.can) throw new HttpError(400, 'bad_user', 'Choose an active person whose role can approve claims.');
  }
  const vals = [b.minAmount, b.kind, b.kind === 'role' ? b.roleKey : null, b.kind === 'user' ? b.userId : null, b.label.trim(), b.appliesTo];
  if (id) {
    const r = await one('UPDATE approval_rules SET min_amount=$1, approver_type=$2, role_key=$3, user_id=$4, label=$5, applies_to=$6 WHERE id=$7 RETURNING id', [...vals, id]);
    if (!r) throw new HttpError(404, 'not_found', 'Rule not found.');
  } else {
    await q('INSERT INTO approval_rules (min_amount, approver_type, role_key, user_id, label, applies_to) VALUES ($1,$2,$3,$4,$5,$6)', vals);
  }
}
export const deleteRule = (id: string) => q('DELETE FROM approval_rules WHERE id = $1', [id]);

/** The levels a claim of this total must pass. */
export async function buildStages(db: Db, claimantId: string, approverId: string | null, total: number, flow: Flow = 'claim'): Promise<Stage[]> {
  const first: Stage = approverId && approverId !== claimantId
    ? { kind: 'user', userId: approverId, label: (await one<Row>('SELECT name FROM users WHERE id = $1', [approverId], db))?.name || 'Approver' }
    : { kind: 'team', label: TEAM_LABEL };
  const stages = [first];
  for (const r of (await listRules(db)).filter((x) => total >= x.minAmount && (x.appliesTo === 'all' || x.appliesTo === flow))) {
    // Nobody approves their own claim: a rule naming the claimant, or a role only the claimant has, goes to the approval team instead.
    let s: Stage = r.kind === 'user' && r.userId !== claimantId ? { kind: 'user', userId: r.userId!, label: r.label || r.who }
      : r.kind === 'role' ? { kind: 'role', roleKey: r.roleKey!, label: r.label || r.who }
      : { kind: 'team', label: r.label || TEAM_LABEL };
    if (s.kind === 'role' && !(await one(`SELECT 1 FROM users WHERE role = $1 AND active AND id <> $2`, [s.roleKey, claimantId], db))
        && (await one(`SELECT 1 FROM users WHERE role = $1 AND id = $2`, [s.roleKey, claimantId], db))) s = { kind: 'team', label: s.label };
    const prev = stages[stages.length - 1];
    // Two levels in a row for the same approver would only mean approving twice (a person, then a role that person holds alone).
    if (prev.kind === s.kind && prev.userId === s.userId && prev.roleKey === s.roleKey) continue;
    if (prev.kind === 'user' && s.kind === 'role' && (await one<Row>(`SELECT count(*)::int AS n, bool_and(id = $2) AS only FROM users WHERE role = $1 AND active`, [s.roleKey, prev.userId], db))?.only) continue;
    stages.push(s);
  }
  return stages;
}

/** Database columns for "who approves now". */
export const stageColumns = (s: Stage | undefined) => ({
  approverId: s?.kind === 'user' ? s.userId! : null,
  approverRole: s?.kind === 'role' ? s.roleKey! : null,
});

/** People to alert when a claim reaches this level. */
export async function stagePeople(s: Stage, claimantId: string): Promise<string[]> {
  if (s.kind === 'user') return [s.userId!];
  const rows = s.kind === 'role'
    ? await q<Row>('SELECT id FROM users WHERE role = $1 AND active', [s.roleKey])
    : await q<Row>(`SELECT u.id FROM users u LEFT JOIN roles r ON r.key = u.role WHERE u.active AND (u.role = 'admin' OR 'claim.approve_final' = ANY(r.permissions))`);
  return rows.map((r) => r.id as string).filter((id) => id !== claimantId);
}

/** Could this person approve the level if it were not their own request? */
const fitsStage = (s: Stage, u: { id: string; role: string; permissions: string[] }) =>
  u.role === 'admin' || u.permissions.includes('claim.approve_any') || (s.kind === 'user' && s.userId === u.id)
  || (s.kind === 'role' && s.roleKey === u.role) || (s.kind === 'team' && u.permissions.includes('claim.approve_final'));

/** Levels nobody else can approve (a role with no other members, an empty approval team). When the company allows it and the
   requester could approve that level, the requester may approve it (marked selfOk); otherwise the level is stuck and the
   request would never move. */
export async function stuckStages(stages: Stage[], claimant: { id: string; role: string; permissions: string[] }, allowSelf: boolean) {
  const out: { level: number; stage: Stage }[] = [];
  for (const [i, s] of stages.entries()) {
    delete s.selfOk;
    if ((await stagePeople(s, claimant.id)).length) continue;
    if (allowSelf && fitsStage(s, claimant)) s.selfOk = true;
    else out.push({ level: i + 1, stage: s });
  }
  return out;
}

/** First start after the update: the old single "two-level threshold" becomes a rule. */
export async function migrateThreshold(db: Db, threshold: number) {
  if (!(threshold > 0)) return false;
  const n = await one<{ n: number }>('SELECT count(*)::int AS n FROM approval_rules', [], db);
  if (n!.n === 0) await q(`INSERT INTO approval_rules (min_amount, approver_type, label) VALUES ($1, 'team', 'Finance / admin final approval')`, [threshold], db);
  return true;
}
