/* Expense claims: drafts, submit → approve (one or more levels, see approvals.ts) / reject → pay (any payment method). */
import { after } from 'next/server';
import { one, q, tx, type Db } from './db';
import { HttpError, can, need } from './http';
import { appUrl, notify, RECIPIENT_COLS, toRecipient, type Recipient } from './notify';
import { getSettings, todayIn } from './settings';
import { fundBalance, lowBalanceAlert } from './petty';
import { buildStages, stageColumns, stagePeople, stuckStages, type Stage } from './approvals';
import { nextClaimNo, payMethod } from './lists';
import type { Claim, ClaimItem, PublicUser } from './types';
import { checkProject } from './projects';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;
const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

export const CLAIM_SELECT = `
  SELECT c.*, u.name AS user_name, u.department, u.position AS user_position, a.name AS approver_name, d.name AS decided_by_name, p.name AS paid_by_name,
         l1.name AS level1_by_name, f.name AS fund_name, ar.name AS approver_role_name, pm.name AS pay_method_name,
         (SELECT COALESCE(array_agg(ca.user_id), '{}') FROM claim_approvals ca WHERE ca.claim_id = c.id) AS approved_by,
         (SELECT count(*) FROM claim_items i WHERE i.claim_id = c.id) AS item_count,
         (SELECT count(*) FROM attachments t WHERE t.claim_id = c.id) AS attachment_count,
         adv.claim_no AS advance_no, adv.total AS advance_total, prj.name AS project_name, prj.code AS project_code
    FROM claims c JOIN users u ON u.id = c.user_id
    LEFT JOIN claims adv ON adv.id = c.advance_id LEFT JOIN projects prj ON prj.id = c.project_id
    LEFT JOIN users a ON a.id = c.approver_id LEFT JOIN users d ON d.id = c.decided_by
    LEFT JOIN users p ON p.id = c.paid_by LEFT JOIN users l1 ON l1.id = c.level1_by
    LEFT JOIN petty_funds f ON f.id = c.fund_id LEFT JOIN roles ar ON ar.key = c.approver_role
    LEFT JOIN payment_methods pm ON pm.key = c.pay_method`;

export function rowToClaim(r: Row): Claim {
  return {
    projectId: r.project_id ?? null, projectName: r.project_name || '', projectCode: r.project_code || '',
    kind: r.kind || 'claim', source: r.source || 'claim', advanceId: r.advance_id, advanceNo: r.advance_no || '', advanceTotal: r.advance_total ?? null,
    payAmount: r.pay_amount ?? null, neededBy: r.needed_by ?? null, settledAt: iso(r.settled_at),
    id: r.id, claimNo: r.claim_no, userId: r.user_id, userName: r.user_name, department: r.department || '', userPosition: r.user_position || '', title: r.title, notes: r.notes,
    status: r.status, approverId: r.approver_id, approverName: r.approver_name || '', total: r.total,
    submittedAt: iso(r.submitted_at), decidedAt: iso(r.decided_at), decidedByName: r.decided_by_name || '', decisionNote: r.decision_note,
    paidAt: iso(r.paid_at), paidByName: r.paid_by_name || '', payMethod: r.pay_method, payRef: r.pay_ref, fundId: r.fund_id, fundName: r.fund_name || '',
    level1ByName: r.level1_by_name || '', level1At: iso(r.level1_at), decidedById: r.decided_by, level1ById: r.level1_by,
    stages: r.stages || [], stage: r.stage ?? 0, approverRole: r.approver_role, approverRoleName: r.approver_role_name || '',
    approvedBy: r.approved_by || [], payMethodName: r.pay_method_name || r.pay_method || '',
    createdAt: iso(r.created_at)!, updatedAt: iso(r.updated_at)!, itemCount: r.item_count, attachmentCount: r.attachment_count,
  };
}

/* ---------- who may do what ---------- */
/** Drafts are private to their owner until submitted. */
export const canView = (u: PublicUser, c: Claim) => c.userId === u.id || (c.status !== 'draft' && seesClaim(u, c));
const seesClaim = (u: PublicUser, c: Claim) =>
  can(u, 'claim.view_all') || can(u, 'claim.approve_any') || c.userId === u.id || c.approverId === u.id || c.decidedById === u.id || c.level1ById === u.id ||
  c.approvedBy.includes(u.id) || (c.status === 'submitted' && waitingFor(u, c)) ||
  (can(u, 'claim.pay') && (c.status === 'approved' || c.status === 'paid')) || (c.source === 'cashbook' && (can(u, 'petty.view') || can(u, 'petty.manage')));
/** Cash book lines are kept by the fund's custodian (who recorded them) or petty cash managers. */
const keepsCashLine = (u: PublicUser, c: Claim) => c.source === 'cashbook' && (c.userId === u.id || can(u, 'petty.manage'));
/** The current level is this person's: named on it, has its role, or (no one named) is in the approval team. */
const waitingFor = (u: PublicUser, c: Claim) =>
  c.approverId === u.id || (!!c.approverRole && c.approverRole === u.role) || (c.approverId === null && !c.approverRole && can(u, 'claim.approve_final'));
export const canEdit = (u: PublicUser, c: Claim) => c.userId === u.id && (c.status === 'draft' || c.status === 'rejected');
/** Nobody approves their own request, except: a level marked selfOk at submit (no one else could approve it, and Settings
   allow it), or someone with "Approve any claim" (admins) when Settings allow that. The history records it either way. */
export const canApprove = (u: PublicUser, c: Claim, adminOwn = false) =>
  c.status === 'submitted' && (c.userId !== u.id ? waitingFor(u, c) || can(u, 'claim.approve_any') : !!c.stages[c.stage]?.selfOk || (adminOwn && can(u, 'claim.approve_any')));
const adminOwnAllowed = async (db?: Db) => (await getSettings(db)).adminApproveOwn !== false;
export const canPay = (u: PublicUser, c: Claim) => c.status === 'approved' && can(u, 'claim.pay');

export function actionsFor(u: PublicUser, c: Claim, adminOwn = false) {
  return {
    edit: canEdit(u, c),
    submit: canEdit(u, c),
    withdraw: c.userId === u.id && c.status === 'submitted' && c.stage === 0 && !c.level1At,
    cancel: c.userId === u.id && ['draft', 'submitted', 'rejected'].includes(c.status),
    delete: c.userId === u.id && c.status === 'draft',
    approve: canApprove(u, c, adminOwn),
    reject: canApprove(u, c, adminOwn),
    pay: canPay(u, c),
    unpay: c.status === 'paid' && can(u, 'claim.pay') && c.source !== 'cashbook',
    // A disbursed advance is closed with an expense claim (the owner starts it).
    settle: c.kind === 'advance' && c.status === 'paid' && c.userId === u.id,
  };
}

export async function getClaim(id: string, db?: Db): Promise<Claim> {
  const r = await one<Row>(`${CLAIM_SELECT} WHERE c.id = $1`, [id], db);
  if (!r) throw new HttpError(404, 'not_found', 'Claim not found.');
  return rowToClaim(r);
}

export async function getClaimFull(id: string, user: PublicUser) {
  const c = await getClaim(id);
  if (!canView(user, c)) throw new HttpError(403, 'forbidden', 'You cannot open this claim.');
  const [items, atts, events, approvals] = await Promise.all([
    q<Row>(`SELECT i.*, cat.name AS category_name, pr.name AS project_name FROM claim_items i LEFT JOIN categories cat ON cat.id = i.category_id LEFT JOIN projects pr ON pr.id = i.project_id WHERE i.claim_id = $1 ORDER BY i.sort, i.expense_date`, [id]),
    q<Row>('SELECT id, filename, mime, size, created_at FROM attachments WHERE claim_id = $1 ORDER BY created_at', [id]),
    q<Row>('SELECT * FROM claim_events WHERE claim_id = $1 ORDER BY at, id', [id]),
    q<Row>('SELECT * FROM claim_approvals WHERE claim_id = $1 ORDER BY stage, at', [id]),
  ]);
  // An advance shows the expense claim that settles it.
  if (c.kind === 'advance') {
    const st = await one<Row>(`SELECT id, claim_no, status, total, pay_amount FROM claims WHERE advance_id = $1 AND status <> 'cancelled' ORDER BY created_at DESC LIMIT 1`, [id]);
    if (st) c.settlement = { id: st.id, claimNo: st.claim_no, status: st.status, total: st.total, payAmount: st.pay_amount };
  }
  c.approvals = approvals.map((a) => ({ stage: a.stage, label: a.label, userName: a.user_name, note: a.note, at: iso(a.at)! }));
  c.items = items.map((i) => ({ id: i.id, expenseDate: i.expense_date, invoiceNo: i.invoice_no || '', qty: i.qty ?? 1, categoryId: i.category_id, categoryName: i.category_name || '', projectId: i.project_id, projectName: i.project_name || '', description: i.description, amount: i.amount }));
  c.attachments = atts.map((a) => ({ id: a.id, filename: a.filename, mime: a.mime, size: a.size, createdAt: iso(a.created_at)! }));
  c.events = events.map((e) => ({ id: e.id, userName: e.user_name, action: e.action, note: e.note, at: iso(e.at)! }));
  // Who can act on the current level, by name (the requester can see who to ask).
  if (c.status === 'submitted') {
    const ids = await stagePeople(c.stages[c.stage] ?? { kind: 'team', label: '' }, c.userId);
    c.waitingNames = ids.length ? (await q<Row>('SELECT name FROM users WHERE id = ANY($1) ORDER BY name', [ids])).map((r) => r.name as string) : [];
  }
  return { claim: c, actions: actionsFor(user, c, await adminOwnAllowed()) };
}

export interface ListFilter { scope: 'mine' | 'approvals' | 'waiting' | 'all'; kind?: 'claim' | 'advance'; status?: string; year?: number; month?: number; search?: string; userId?: string; limit?: number }
export async function listClaims(user: PublicUser, f: ListFilter) {
  const where: string[] = [], p: unknown[] = [];
  /** Adds a parameter and returns its placeholder. */
  const v = (x: unknown) => { p.push(x); return `$${p.length}`; };
  if (f.scope === 'mine') where.push(`c.user_id = ${v(user.id)}`);
  // My own claims and advances still waiting for someone else's approval.
  else if (f.scope === 'waiting') where.push(`c.user_id = ${v(user.id)} AND c.status = 'submitted'`);
  else if (f.scope === 'approvals') {
    const me = v(user.id);
    // Only add the role as a parameter when the query uses it: PostgreSQL rejects parameters it never sees.
    const mine = can(user, 'claim.approve_any') ? 'TRUE'
      : `c.approver_id = ${me} OR c.approver_role = ${v(user.role)}${can(user, 'claim.approve_final') ? ' OR (c.approver_id IS NULL AND c.approver_role IS NULL)' : ''}`;
    const ownOk = can(user, 'claim.approve_any') && (await adminOwnAllowed()) ? 'TRUE' : `(c.stages -> c.stage ->> 'selfOk') = 'true'`;
    where.push(`c.status = 'submitted' AND (c.user_id <> ${me} OR ${ownOk}) AND (${mine} OR (c.user_id = ${me} AND ${ownOk}))`);
  } else if (!can(user, 'claim.view_all') && !can(user, 'claim.approve_any')) {
    // Same rule as canView.
    const me = v(user.id), role = v(user.role);
    const extra = [
      `(c.status = 'submitted' AND c.approver_role = ${role})`,
      `EXISTS (SELECT 1 FROM claim_approvals ca WHERE ca.claim_id = c.id AND ca.user_id = ${me})`,
      can(user, 'claim.pay') ? `c.status IN ('approved','paid')` : '',
      can(user, 'claim.approve_final') ? `(c.status = 'submitted' AND c.approver_id IS NULL AND c.approver_role IS NULL)` : '',
    ].filter(Boolean);
    where.push(`(c.user_id = ${me} OR c.approver_id = ${me} OR c.decided_by = ${me} OR c.level1_by = ${me}${extra.map((x) => ' OR ' + x).join('')})`);
  }
  // Other people's drafts stay private.
  if (f.scope !== 'mine') where.push(`(c.status <> 'draft' OR c.user_id = ${v(user.id)})`);
  if (f.kind) where.push(`c.kind = ${v(f.kind)}`);
  if (f.status) where.push(`c.status = ${v(f.status)}`);
  if (f.userId) where.push(`c.user_id = ${v(f.userId)}`);
  if (f.year) where.push(`EXTRACT(YEAR FROM COALESCE(c.submitted_at, c.created_at)) = ${v(f.year)}`);
  if (f.month) where.push(`EXTRACT(MONTH FROM COALESCE(c.submitted_at, c.created_at)) = ${v(f.month)}`);
  if (f.search) { const s = v(`%${f.search}%`); where.push(`(c.claim_no ILIKE ${s} OR c.title ILIKE ${s} OR u.name ILIKE ${s})`); }
  const lim = v(Math.min(f.limit || 300, 1000));
  const rows = await q<Row>(`${CLAIM_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY COALESCE(c.submitted_at, c.created_at) DESC LIMIT ${lim}`, p);
  return rows.map(rowToClaim);
}

/* ---------- writing ---------- */
export interface ClaimIn { title: string; notes: string; approverId: string | null; items: ClaimItem[]; advanceId?: string | null; projectId?: string | null }
export interface AdvanceIn { title: string; notes: string; approverId: string | null; projectId?: string | null; items: { description: string; qty: number; amount: number }[]; amount?: number; neededBy: string | null }
/** An advance's lines (or one line with the purpose, for a single-amount request). */
const advanceItems = (b: AdvanceIn): ClaimItem[] => {
  const day = b.neededBy || new Date().toISOString().slice(0, 10);
  return b.items.length
    ? b.items.map((i) => ({ expenseDate: day, categoryId: null, description: i.description.trim(), qty: i.qty, amount: i.amount }))
    : [{ expenseDate: day, categoryId: null, description: b.title.trim(), amount: b.amount ?? 0 }];
};

async function addEvent(db: Db, claimId: string, user: PublicUser | null, action: string, note = '') {
  await q('INSERT INTO claim_events (claim_id, user_id, user_name, action, note) VALUES ($1,$2,$3,$4,$5)', [claimId, user?.id ?? null, user?.name ?? 'System', action, note], db);
}

/** Replaces a claim's lines. A line with no project of its own takes the claim's project. */
async function writeItems(db: Db, claimId: string, items: ClaimItem[], projectId: string | null = null) {
  await q('DELETE FROM claim_items WHERE claim_id = $1', [claimId], db);
  for (const [i, it] of items.entries()) {
    await q('INSERT INTO claim_items (claim_id, expense_date, category_id, project_id, description, amount, sort, invoice_no, qty) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [claimId, it.expenseDate, it.categoryId || null, it.projectId || projectId, it.description.trim(), Math.round(it.amount * 100) / 100, i, (it.invoiceNo ?? '').trim(), it.qty ?? 1], db);
  }
  await q('UPDATE claims SET total = COALESCE((SELECT sum(amount) FROM claim_items WHERE claim_id = $1), 0), updated_at = now() WHERE id = $1', [claimId], db);
}

async function checkApprover(db: Db, user: PublicUser, approverId: string | null) {
  if (!approverId) return;
  if (approverId === user.id) throw new HttpError(400, 'self_approver', 'You cannot approve your own claim. Pick another approver.');
  const a = await one<Row>(`SELECT u.active, 'claim.approve' = ANY(r.permissions) OR u.role = 'admin' AS can FROM users u LEFT JOIN roles r ON r.key = u.role WHERE u.id = $1`, [approverId], db);
  if (!a || !a.active || !a.can) throw new HttpError(400, 'bad_approver', 'That person cannot approve claims.');
}

/** An expense claim can settle one of the person's own disbursed advances that no other claim is settling. */
async function checkAdvance(db: Db, user: PublicUser, advanceId: string | null | undefined, claimId?: string) {
  if (!advanceId) return null;
  const a = await one<Row>(`SELECT id, user_id, kind, status FROM claims WHERE id = $1`, [advanceId], db);
  if (!a || a.kind !== 'advance' || a.user_id !== user.id) throw new HttpError(400, 'bad_advance', 'Choose one of your own cash advances.');
  if (a.status !== 'paid') throw new HttpError(400, 'advance_not_open', 'Only a disbursed, unsettled advance can be settled.');
  const other = await one(`SELECT 1 FROM claims WHERE advance_id = $1 AND status <> 'cancelled' AND id <> COALESCE($2::uuid, '00000000-0000-0000-0000-000000000000')`, [advanceId, claimId ?? null], db);
  if (other) throw new HttpError(409, 'advance_in_use', 'Another claim is already settling this advance.');
  return advanceId;
}

export async function createAdvance(user: PublicUser, b: AdvanceIn) {
  need(user, 'advance.request', 'Your role cannot request cash advances.');
  return tx(async (db) => {
    await checkApprover(db, user, b.approverId);
    await db.query('SELECT pg_advisory_xact_lock(825002)');
    const projectId = await checkProject(db, b.projectId);
    const r = await one<Row>(`INSERT INTO claims (kind, claim_no, user_id, title, notes, approver_id, needed_by, project_id) VALUES ('advance', $1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [await nextClaimNo(db, new Date(), 'advance'), user.id, b.title.trim(), b.notes.trim(), b.approverId, b.neededBy, projectId], db);
    await writeItems(db, r!.id, advanceItems(b), projectId);
    await addEvent(db, r!.id, user, 'Cash advance requested');
    return r!.id as string;
  });
}

export async function updateAdvance(user: PublicUser, id: string, b: AdvanceIn) {
  await tx(async (db) => {
    const c = await getClaim(id, db);
    if (c.kind !== 'advance' || !canEdit(user, c)) throw new HttpError(409, 'locked', 'This advance can no longer be changed.');
    await checkApprover(db, user, b.approverId);
    const projectId = await checkProject(db, b.projectId, c.projectId);
    await q('UPDATE claims SET title = $2, notes = $3, approver_id = $4, needed_by = $5, project_id = $6, updated_at = now() WHERE id = $1', [id, b.title.trim(), b.notes.trim(), b.approverId, b.neededBy, projectId], db);
    await writeItems(db, id, advanceItems(b), projectId);
  });
}

export async function createClaim(user: PublicUser, b: ClaimIn) {
  need(user, 'claim.create', 'Your role cannot create claims.');
  return tx(async (db) => {
    await checkApprover(db, user, b.approverId);
    const advanceId = await checkAdvance(db, user, b.advanceId);
    // Several people may submit at once; claim numbers are taken one at a time.
    await db.query('SELECT pg_advisory_xact_lock(825002)');
    const projectId = await checkProject(db, b.projectId);
    const r = await one<Row>(`INSERT INTO claims (claim_no, user_id, title, notes, approver_id, advance_id, project_id) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [await nextClaimNo(db), user.id, b.title.trim(), b.notes.trim(), b.approverId, advanceId, projectId], db);
    await writeItems(db, r!.id, b.items, projectId);
    await addEvent(db, r!.id, user, 'Created');
    return r!.id as string;
  });
}

export async function updateClaim(user: PublicUser, id: string, b: ClaimIn) {
  await tx(async (db) => {
    const c = await getClaim(id, db);
    if (c.kind !== 'claim' || !canEdit(user, c)) throw new HttpError(409, 'locked', 'This claim can no longer be changed.');
    await checkApprover(db, user, b.approverId);
    const advanceId = await checkAdvance(db, user, b.advanceId, id);
    const projectId = await checkProject(db, b.projectId, c.projectId);
    await q('UPDATE claims SET title = $2, notes = $3, approver_id = $4, advance_id = $5, project_id = $6, updated_at = now() WHERE id = $1', [id, b.title.trim(), b.notes.trim(), b.approverId, advanceId, projectId], db);
    await writeItems(db, id, b.items, projectId);
  });
}

/* People to tell */
async function recipients(ids: (string | null)[]): Promise<Recipient[]> {
  const list = ids.filter(Boolean) as string[];
  if (!list.length) return [];
  return (await q<Row>(`SELECT ${RECIPIENT_COLS} FROM users WHERE id = ANY($1) AND active`, [list])).map(toRecipient);
}
/** Active people whose role has this permission (admins always do). */
export async function holders(perm: string) {
  return (await q<Row>(`SELECT u.id FROM users u LEFT JOIN roles r ON r.key = u.role WHERE u.active AND (u.role = 'admin' OR $1 = ANY(r.permissions))`, [perm])).map((r) => r.id as string);
}

const money = async (n: number) => {
  const s = await getSettings();
  return `${s.currency} ${n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
};
const link = async (c: Claim) => `${await appUrl()}/claims/${c.id}`;

/** Alert the people of a level that a claim is waiting for them. */
async function alertStage(c: Claim, stage: Stage, n: number, of: number, prevName?: string) {
  await notify(await recipients(await stagePeople(stage, c.userId)), {
    title: of > 1 ? `Approval needed (level ${n} of ${of}): ${c.claimNo}` : `Approval needed: ${c.claimNo}`,
    lines: [['From', c.userName], ['Claim', c.title], ['Amount', await money(c.total)], ['Items', String(c.itemCount)], ...(prevName ? [['Approved so far by', prevName] as [string, string]] : [])],
    link: await link(c), linkLabel: 'Review claim',
  }, { group: n === 1 });
}

export async function submitClaim(user: PublicUser, id: string) {
  const c = await tx(async (db) => {
    const c = await getClaim(id, db);
    if (!canEdit(user, c)) throw new HttpError(409, 'locked', 'This claim cannot be submitted now.');
    if (!c.itemCount || c.total <= 0) throw new HttpError(400, 'no_items', 'Add at least one expense item first.');
    // The levels are fixed now. No approver picked = the approval team; after a rejection it goes back to the first level.
    const first = c.approverId ?? c.stages[0]?.userId ?? c.level1ById;
    // Cash advances, and the claims that settle them, follow the cash advance approval route.
    const flow = c.kind === 'advance' || c.advanceId ? 'advance' : 'claim';
    const stages = await buildStages(db, user.id, first && first !== user.id ? first : null, c.total, flow);
    // Refuse a submit that could never be approved, rather than leave it waiting where nobody sees it.
    const stuck = await stuckStages(stages, user, (await getSettings(db)).selfApproveWhenAlone !== false);
    if (stuck.length) {
      const { level, stage } = stuck[0];
      const what = c.kind === 'advance' ? 'advance' : 'claim';
      const fix = stage.kind === 'role'
        ? `Nobody else has that role yet: ask an admin to give it to someone in Settings → People.`
        : `Nobody else is in the approval team: pick an approver on the ${what}, or ask an admin to give another person a role with "Team approvals & final approval" (e.g. Finance).`;
      throw new HttpError(409, 'no_approver', `This ${what} cannot be submitted yet: there is no one (other than you) to approve level ${level}, ${stage.label}. ${fix}`);
    }
    const col = stageColumns(stages[0]);
    await q(`UPDATE claims SET status = 'submitted', submitted_at = now(), stages = $2, stage = 0, approver_id = $3, approver_role = $4,
               decided_at = NULL, decided_by = NULL, decision_note = '', level1_by = NULL, level1_at = NULL, updated_at = now() WHERE id = $1`,
      [id, JSON.stringify(stages), col.approverId, col.approverRole], db);
    await q('DELETE FROM claim_approvals WHERE claim_id = $1', [id], db);
    await addEvent(db, id, user, c.status === 'rejected' ? 'Resubmitted' : 'Submitted',
      stages.length > 1 ? `Approval route: ${stages.map((x) => x.label).join(' → ')}` : '');
    return getClaim(id, db);
  });
  after(() => alertStage(c, c.stages[0], 1, c.stages.length));
  return c;
}

export async function approveClaim(user: PublicUser, id: string, note: string) {
  const out = await tx(async (db) => {
    await q('SELECT 1 FROM claims WHERE id = $1 FOR UPDATE', [id], db);
    const c = await getClaim(id, db);
    if (!canApprove(user, c, await adminOwnAllowed(db))) throw new HttpError(409, 'cannot_approve', 'You cannot approve this claim.');
    // Claims submitted before levels existed have no stages: one approval finishes them.
    const stages = c.stages.length ? c.stages : [{ kind: 'team', label: 'Approver' } as Stage];
    const here = stages[c.stage] ?? stages[stages.length - 1];
    await q('INSERT INTO claim_approvals (claim_id, stage, label, user_id, user_name, note) VALUES ($1,$2,$3,$4,$5,$6)', [id, c.stage, here.label, user.id, user.name, note], db);
    const next = stages[c.stage + 1];
    if (next) {
      const col = stageColumns(next);
      await q(`UPDATE claims SET stage = stage + 1, approver_id = $2, approver_role = $3, updated_at = now() WHERE id = $1`, [id, col.approverId, col.approverRole], db);
      await addEvent(db, id, user, `Approved (level ${c.stage + 1} of ${stages.length})${c.userId === user.id ? ' — own request' : ''} — sent to ${next.label}`, note);
    } else {
      await q(`UPDATE claims SET status = 'approved', decided_at = now(), decided_by = $2, decision_note = $3, updated_at = now() WHERE id = $1`, [id, user.id, note], db);
      await addEvent(db, id, user, `${stages.length > 1 ? `Approved (final, level ${stages.length})` : 'Approved'}${c.userId === user.id ? ' — own request' : ''}`, note);
    }
    return { claim: await getClaim(id, db), next };
  });
  const c = out.claim;
  after(async () => {
    const amount = await money(c.total);
    if (out.next) {
      await alertStage(c, out.next, c.stage + 1, c.stages.length, user.name);
      await notify(await recipients([c.userId]), {
        title: `${c.claimNo} approved at level ${c.stage} — now with ${out.next.label}`, lines: [['Claim', c.title], ['Amount', amount], ['Approved by', user.name]], link: await link(c),
      });
    } else {
      await notify(await recipients([c.userId]), {
        title: `Approved: ${c.claimNo}`, lines: [['Claim', c.title], ['Amount', amount], ['Approved by', user.name], ...(note ? [['Note', note] as [string, string]] : [])], link: await link(c),
      });
      await notify(await recipients((await holders('claim.pay')).filter((id) => id !== user.id)), {
        title: `Ready to pay: ${c.claimNo}`, lines: [['To', c.userName], ['Claim', c.title], ['Amount', amount]], link: await link(c), linkLabel: 'Pay claim',
      }, { group: true, finance: true });
    }
  });
  return c;
}

export async function rejectClaim(user: PublicUser, id: string, note: string) {
  if (!note.trim()) throw new HttpError(400, 'note_required', 'Please give a reason for rejecting.');
  const c = await tx(async (db) => {
    await q('SELECT 1 FROM claims WHERE id = $1 FOR UPDATE', [id], db);
    const c = await getClaim(id, db);
    if (!canApprove(user, c, await adminOwnAllowed(db))) throw new HttpError(409, 'cannot_approve', 'You cannot reject this claim.');
    await q(`UPDATE claims SET status = 'rejected', decided_at = now(), decided_by = $2, decision_note = $3, updated_at = now() WHERE id = $1`, [id, user.id, note.trim()], db);
    await addEvent(db, id, user, 'Rejected', note.trim());
    return getClaim(id, db);
  });
  after(async () => notify(await recipients([c.userId]), {
    title: `Rejected: ${c.claimNo}`, lines: [['Claim', c.title], ['Amount', await money(c.total)], ['By', user.name], ['Reason', note.trim()]], link: await link(c), linkLabel: 'Edit and resubmit',
  }));
  return c;
}

export interface PayIn { method: string; fundId: string | null; ref: string; date: string }
export async function payClaim(user: PublicUser, id: string, b: PayIn) {
  const out = await tx(async (db) => {
    await q('SELECT 1 FROM claims WHERE id = $1 FOR UPDATE', [id], db);
    const c = await getClaim(id, db);
    if (!canPay(user, c)) throw new HttpError(409, 'cannot_pay', 'Only approved claims can be paid.');
    const m = await payMethod(b.method, db);
    if (!m || !m.active) throw new HttpError(400, 'bad_method', 'Choose a payment method.');
    // A claim settling an advance moves only the difference: + the company pays, − the employee returns the rest.
    let amount = c.total;
    if (c.advanceId) {
      await q('SELECT 1 FROM claims WHERE id = $1 FOR UPDATE', [c.advanceId], db);
      const adv = await getClaim(c.advanceId, db);
      if (adv.status !== 'paid') throw new HttpError(409, 'advance_not_open', `Advance ${adv.claimNo} must be disbursed (and not settled) before this claim can settle it.`);
      amount = Math.round((c.total - adv.total) * 100) / 100;
    }
    const petty = m.kind === 'petty_cash' && amount !== 0;
    let after: number | null = null;
    if (petty) {
      if (!b.fundId) throw new HttpError(400, 'fund_required', 'Choose the petty cash fund.');
      const f = await one<Row>('SELECT * FROM petty_funds WHERE id = $1 FOR UPDATE', [b.fundId], db);
      if (!f || !f.active) throw new HttpError(400, 'bad_fund', 'That petty cash fund is not available.');
      const bal = await fundBalance(b.fundId, db);
      if (amount > 0 && bal < amount) throw new HttpError(409, 'insufficient', `Not enough petty cash: balance is ${bal.toLocaleString()} but ${amount.toLocaleString()} is needed. Top up the fund first.`);
      const what = c.kind === 'advance' ? 'Cash advance' : c.advanceId ? (amount > 0 ? 'Settlement, balance paid' : 'Settlement, unused advance returned') : '';
      await q(`INSERT INTO petty_txns (fund_id, kind, amount, claim_id, txn_date, note, created_by, created_by_name) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [b.fundId, amount > 0 ? 'payout' : 'return', -amount, id, b.date, `${c.claimNo} · ${c.userName} · ${what ? what + ' · ' : ''}${c.title}`, user.id, user.name], db);
      after = bal - amount;
    }
    await q(`UPDATE claims SET status = 'paid', paid_at = $2::date + (now() - date_trunc('day', now())), paid_by = $3, pay_method = $4, pay_ref = $5, fund_id = $6, pay_amount = $7, updated_at = now() WHERE id = $1`,
      [id, b.date, user.id, m.key, b.ref.trim(), petty ? b.fundId : null, amount], db);
    if (c.advanceId) {
      await q(`UPDATE claims SET status = 'settled', settled_at = now(), updated_at = now() WHERE id = $1`, [c.advanceId], db);
      await q('INSERT INTO claim_events (claim_id, user_id, user_name, action, note) VALUES ($1,$2,$3,$4,$5)', [c.advanceId, user.id, user.name, `Settled by ${c.claimNo}`,
        amount > 0 ? `Company paid the difference: ${amount.toLocaleString()}` : amount < 0 ? `Employee returned: ${(-amount).toLocaleString()}` : 'Expenses equal the advance'], db);
    }
    await addEvent(db, id, user, c.kind === 'advance' ? `Disbursed by ${m.name}` : c.advanceId ? (amount > 0 ? `Settled: difference paid by ${m.name}` : amount < 0 ? `Settled: unused advance returned by ${m.name}` : 'Settled: no difference') : `Paid by ${m.name}`, b.ref.trim());
    return { claim: await getClaim(id, db), balanceAfter: after };
  });
  const c = out.claim;
  after(async () => {
    await notify(await recipients([c.userId]), {
      title: c.kind === 'advance' ? `Advance disbursed: ${c.claimNo}` : c.advanceId ? `Settled: ${c.claimNo}` : `Paid: ${c.claimNo}`,
      lines: [['Claim', c.title], ['Amount', await money(c.advanceId ? Math.abs(c.payAmount ?? 0) : c.total)], ...(c.advanceId ? [['Advance', `${c.advanceNo} · ${(c.payAmount ?? 0) >= 0 ? 'company paid the difference' : 'you returned the unused part'}`] as [string, string]] : []), ['Method', c.fundName ? `${c.payMethodName} (${c.fundName})` : c.payMethodName], ...(c.payRef ? [['Reference', c.payRef] as [string, string]] : [])], link: await link(c),
    });
    if (c.fundId && out.balanceAfter !== null) await lowBalanceAlert(c.fundId, out.balanceAfter);
  });
  return c;
}

/** Undo a payment. A petty cash payout is reversed with a new ledger line, so the ledger keeps its history. */
export async function unpayClaim(user: PublicUser, id: string, note: string) {
  return tx(async (db) => {
    await q('SELECT 1 FROM claims WHERE id = $1 FOR UPDATE', [id], db);
    const c = await getClaim(id, db);
    if (c.status !== 'paid' || !can(user, 'claim.pay')) throw new HttpError(409, 'cannot_unpay', 'This payment cannot be undone.');
    if (c.source === 'cashbook') throw new HttpError(409, 'cashbook', 'This is a cash book line: change or delete it in the cash book.');
    if (c.kind === 'advance' && await one(`SELECT 1 FROM claims WHERE advance_id = $1 AND status <> 'cancelled'`, [id], db))
      throw new HttpError(409, 'advance_in_use', 'An expense claim (even a draft) is linked to this advance. Cancel that claim, or remove the advance from it, first.');
    const moved = c.payAmount ?? c.total;
    if (c.fundId && moved !== 0) {
      await q(`INSERT INTO petty_txns (fund_id, kind, amount, claim_id, txn_date, note, created_by, created_by_name) VALUES ($1,'reversal',$2,$3,$4,$5,$6,$7)`,
        [c.fundId, moved, id, todayIn((await getSettings(db)).timezone), `Reversed ${c.claimNo}${note ? ' · ' + note : ''}`, user.id, user.name], db);
    }
    await q(`UPDATE claims SET status = 'approved', paid_at = NULL, paid_by = NULL, pay_method = NULL, pay_ref = '', fund_id = NULL, pay_amount = NULL, updated_at = now() WHERE id = $1`, [id], db);
    if (c.advanceId) {
      await q(`UPDATE claims SET status = 'paid', settled_at = NULL, updated_at = now() WHERE id = $1 AND status = 'settled'`, [c.advanceId], db);
      await q('INSERT INTO claim_events (claim_id, user_id, user_name, action, note) VALUES ($1,$2,$3,$4,$5)', [c.advanceId, user.id, user.name, `Settlement by ${c.claimNo} undone`, note], db);
    }
    await addEvent(db, id, user, 'Payment undone', note);
    return getClaim(id, db);
  });
}

export async function withdrawClaim(user: PublicUser, id: string) {
  return tx(async (db) => {
    const c = await getClaim(id, db);
    if (!actionsFor(user, c).withdraw) throw new HttpError(409, 'cannot_withdraw', 'This claim cannot be withdrawn now.');
    await q(`UPDATE claims SET status = 'draft', submitted_at = NULL, updated_at = now() WHERE id = $1`, [id], db);
    await addEvent(db, id, user, 'Withdrawn to draft');
    return getClaim(id, db);
  });
}

export async function cancelClaim(user: PublicUser, id: string) {
  return tx(async (db) => {
    const c = await getClaim(id, db);
    if (!actionsFor(user, c).cancel) throw new HttpError(409, 'cannot_cancel', 'This claim cannot be cancelled.');
    await q(`UPDATE claims SET status = 'cancelled', updated_at = now() WHERE id = $1`, [id], db);
    await addEvent(db, id, user, 'Cancelled');
    return getClaim(id, db);
  });
}

export async function deleteDraft(user: PublicUser, id: string) {
  const c = await getClaim(id);
  if (!actionsFor(user, c).delete) throw new HttpError(409, 'cannot_delete', 'Only your own drafts can be deleted.');
  await q('DELETE FROM claims WHERE id = $1', [id]);
}

/* ---------- attachments ---------- */
const ALLOWED = /^(image\/(jpeg|png|webp|gif|heic|heif)|application\/pdf)$/;
export async function addAttachment(user: PublicUser, claimId: string, file: File) {
  const s = await getSettings();
  const c = await getClaim(claimId);
  const allowed = canEdit(user, c) || (c.userId === user.id && c.status === 'submitted') || can(user, 'claim.pay') || can(user, 'claim.approve_any') || keepsCashLine(user, c);
  if (!allowed) throw new HttpError(403, 'forbidden', 'You cannot add files to this claim.');
  if (!ALLOWED.test(file.type)) throw new HttpError(400, 'bad_type', 'Only photos (JPG, PNG, WEBP, HEIC) and PDF files can be attached.');
  if (file.size > s.maxAttachmentMb * 1024 * 1024) throw new HttpError(413, 'too_big', `Files can be up to ${s.maxAttachmentMb} MB.`);
  const data = Buffer.from(await file.arrayBuffer());
  const name = (file.name || 'receipt').replace(/[^\w.\- ()]/g, '_').slice(0, 120);
  const r = await one<Row>('INSERT INTO attachments (claim_id, filename, mime, size, data, uploaded_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, created_at',
    [claimId, name, file.type, data.length, data, user.id]);
  return { id: r!.id, filename: name, mime: file.type, size: data.length, createdAt: iso(r!.created_at)! };
}

export async function getAttachment(user: PublicUser, id: string) {
  const a = await one<Row>('SELECT * FROM attachments WHERE id = $1', [id]);
  if (!a) throw new HttpError(404, 'not_found', 'File not found.');
  const c = await getClaim(a.claim_id);
  if (!canView(user, c)) throw new HttpError(403, 'forbidden', 'You cannot open this file.');
  return { filename: a.filename as string, mime: a.mime as string, data: a.data as Buffer, claim: c };
}

export async function deleteAttachment(user: PublicUser, id: string) {
  const a = await one<Row>('SELECT claim_id FROM attachments WHERE id = $1', [id]);
  if (!a) return;
  const c = await getClaim(a.claim_id);
  if (!canEdit(user, c) && !can(user, 'claim.approve_any') && !keepsCashLine(user, c)) throw new HttpError(403, 'forbidden', 'Files can only be removed while the claim is a draft.');
  await q('DELETE FROM attachments WHERE id = $1', [id]);
}
