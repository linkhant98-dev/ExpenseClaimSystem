/* Project master: code, name, client, manager, budget, dates and status.
   Expense claims and cash advances link to a project (claims.project_id); each expense line carries its project
   (claim_items.project_id, defaulting to the claim's), so cash book lines and mixed claims count per line.
   Spending = approved or paid expense lines; advances count separately (money lent until settled). */
import ExcelJS from 'exceljs';
import { one, q, type Db } from './db';
import { can, HttpError } from './http';
import { canView, CLAIM_SELECT, rowToClaim } from './claims';
import { byGroup, monthsIn } from './reports';
import { getSettings } from './settings';
import type { Project, ProjectStatus, PublicUser } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

export const seesAllProjects = (u: PublicUser) => can(u, 'project.manage') || can(u, 'report.view_all');

const SELECT = `
  SELECT p.*, m.name AS manager_name,
    COALESCE((SELECT sum(i.amount) FROM claim_items i JOIN claims c ON c.id = i.claim_id WHERE COALESCE(i.project_id, c.project_id) = p.id AND c.kind = 'claim' AND c.status IN ('approved','paid')), 0)::numeric AS spent,
    COALESCE((SELECT sum(i.amount) FROM claim_items i JOIN claims c ON c.id = i.claim_id WHERE COALESCE(i.project_id, c.project_id) = p.id AND c.kind = 'claim' AND c.status = 'submitted'), 0)::numeric AS pending,
    COALESCE((SELECT sum(c.total) FROM claims c WHERE c.project_id = p.id AND c.kind = 'advance' AND c.status = 'paid'), 0)::numeric AS advances_out,
    (SELECT count(DISTINCT i.claim_id)::int FROM claim_items i JOIN claims c ON c.id = i.claim_id WHERE i.project_id = p.id AND c.status <> 'cancelled')
      + (SELECT count(*)::int FROM claims c WHERE c.project_id = p.id AND c.status <> 'cancelled' AND NOT EXISTS (SELECT 1 FROM claim_items i WHERE i.claim_id = c.id AND i.project_id = p.id)) AS used
  FROM projects p LEFT JOIN users m ON m.id = p.manager_id`;

const day = (d: unknown) => (d ? (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10)) : null);
function toProject(r: Row): Project {
  return {
    id: r.id, code: r.code || '', name: r.name, client: r.client || '', managerId: r.manager_id, managerName: r.manager_name || '',
    budget: r.budget ?? null, startDate: day(r.start_date), endDate: day(r.end_date), status: r.status, description: r.description || '',
    active: r.status !== 'closed', spent: r.spent ?? 0, pending: r.pending ?? 0, advancesOut: r.advances_out ?? 0, used: r.used ?? 0,
  };
}
const ORDER = `ORDER BY CASE p.status WHEN 'active' THEN 0 WHEN 'on_hold' THEN 1 ELSE 2 END, p.code = '', p.code, p.name`;

/** For pickers: open projects (or all, for the master list in Settings). */
export async function listProjects(all = true): Promise<Project[]> {
  return (await q<Row>(`${SELECT} ${all ? '' : `WHERE p.status = 'active'`} ${ORDER}`)).map(toProject);
}

/** The Projects screen: every project for managers of the master and company reporting, otherwise the ones you manage. */
export async function projectList(user: PublicUser) {
  const all = seesAllProjects(user);
  return (await q<Row>(`${SELECT} ${all ? '' : 'WHERE p.manager_id = $1'} ${ORDER}`, all ? [] : [user.id])).map(toProject);
}

export async function getProject(user: PublicUser, id: string) {
  const r = await one<Row>(`${SELECT} WHERE p.id = $1`, [id]);
  if (!r) throw new HttpError(404, 'not_found', 'Project not found.');
  if (!seesAllProjects(user) && r.manager_id !== user.id) throw new HttpError(403, 'forbidden', 'You cannot open this project.');
  return toProject(r);
}

export interface ProjectIn {
  code: string; name: string; client: string; managerId: string | null; budget: number | null;
  startDate: string | null; endDate: string | null; status: ProjectStatus; description: string;
}
export async function saveProject(b: ProjectIn, id?: string) {
  const name = b.name.trim(), code = b.code.trim().toUpperCase();
  if (await one('SELECT 1 FROM projects WHERE lower(name) = lower($1) AND id IS DISTINCT FROM $2', [name, id ?? null])) throw new HttpError(409, 'duplicate', `A project called "${name}" already exists.`);
  if (code && await one('SELECT 1 FROM projects WHERE upper(code) = $1 AND id IS DISTINCT FROM $2', [code, id ?? null])) throw new HttpError(409, 'duplicate', `Project code ${code} is already used.`);
  if (b.startDate && b.endDate && b.endDate < b.startDate) throw new HttpError(400, 'dates', 'The end date is before the start date.');
  const vals = [code, name, b.client.trim(), b.managerId || null, b.budget, b.startDate, b.endDate, b.status, b.description.trim(), b.status !== 'closed'];
  if (id) {
    const r = await one(`UPDATE projects SET code=$1, name=$2, client=$3, manager_id=$4, budget=$5, start_date=$6, end_date=$7, status=$8, description=$9, active=$10 WHERE id=$11 RETURNING id`, [...vals, id]);
    if (!r) throw new HttpError(404, 'not_found', 'Project not found.');
    return id;
  }
  return (await one<Row>(`INSERT INTO projects (code, name, client, manager_id, budget, start_date, end_date, status, description, active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`, vals))!.id as string;
}

/** A project picked on a claim or advance must be open; one already on it may stay even if it closed since. */
export async function checkProject(db: Db, projectId: string | null | undefined, keep?: string | null) {
  if (!projectId) return null;
  const p = await one<Row>('SELECT status, name FROM projects WHERE id = $1', [projectId], db);
  if (!p) throw new HttpError(400, 'bad_project', 'That project does not exist.');
  if (p.status !== 'active' && projectId !== keep) throw new HttpError(400, 'project_closed', `Project ${p.name} is ${p.status === 'on_hold' ? 'on hold' : 'closed'}; pick another.`);
  return projectId;
}

/* ---------- one project ---------- */
export async function projectDetail(user: PublicUser, id: string, range: { from: string; to: string }) {
  const project = await getProject(user, id);
  const { from, to } = range;
  const lines = await q<Row>(`
    SELECT i.id, i.expense_date, i.description, i.amount, i.invoice_no, c.id AS claim_id, c.claim_no, c.title, c.status, c.source, u.name AS employee,
           COALESCE(cat.name, 'Uncategorised') AS category, COALESCE(NULLIF(cat.group_name, ''), cat.name, 'Uncategorised') AS cat_group
      FROM claim_items i JOIN claims c ON c.id = i.claim_id JOIN users u ON u.id = c.user_id LEFT JOIN categories cat ON cat.id = i.category_id
     WHERE COALESCE(i.project_id, c.project_id) = $1 AND c.kind = 'claim' AND c.status IN ('submitted','approved','paid') AND i.expense_date BETWEEN $2 AND $3
     ORDER BY i.expense_date DESC, c.claim_no`, [id, from, to]);
  const spentRows = lines.filter((l) => l.status !== 'submitted');
  const rawClaims = await q<Row>(`
    SELECT base.*,
           COALESCE(
             (SELECT sum(i.amount) FROM claim_items i WHERE i.claim_id = base.id AND COALESCE(i.project_id, base.project_id) = $1),
             CASE WHEN base.project_id = $1 AND NOT EXISTS (SELECT 1 FROM claim_items i WHERE i.claim_id = base.id) THEN base.total ELSE 0 END
           )::numeric AS allocated_amount,
           COALESCE(
             (SELECT max(i.expense_date) FROM claim_items i WHERE i.claim_id = base.id AND COALESCE(i.project_id, base.project_id) = $1),
             (COALESCE(base.submitted_at, base.created_at))::date
           ) AS project_date
      FROM (${CLAIM_SELECT}
             WHERE c.kind = 'claim'
               AND (c.project_id = $1 OR EXISTS (SELECT 1 FROM claim_items i WHERE i.claim_id = c.id AND i.project_id = $1))) base
     ORDER BY project_date DESC, base.claim_no DESC`, [id]);
  const claims = rawClaims
    .filter((r) => canView(user, rowToClaim(r)))
    .filter((r) => { const d = day(r.project_date); return !d || (d >= from && d <= to); })
    .map((r) => ({
      id: r.id as string,
      claimNo: r.claim_no as string,
      title: r.title as string,
      employee: r.user_name as string,
      date: day(r.project_date) || '',
      allocatedAmount: Number(r.allocated_amount ?? 0),
      total: Number(r.total ?? 0),
      status: r.status as string,
      source: (r.source || 'claim') as string,
    }));
  const advances = await q<Row>(`
    SELECT c.id, c.claim_no, c.title, c.status, c.total, c.created_at, c.paid_at, u.name AS employee,
           s.id AS settle_id, s.claim_no AS settle_no, s.total AS settle_total
      FROM claims c JOIN users u ON u.id = c.user_id
      LEFT JOIN LATERAL (SELECT x.id, x.claim_no, x.total FROM claims x WHERE x.advance_id = c.id AND x.status <> 'cancelled' ORDER BY x.created_at DESC LIMIT 1) s ON true
     WHERE c.project_id = $1 AND c.kind = 'advance' AND c.status NOT IN ('draft','cancelled')
     ORDER BY c.created_at DESC`, [id]);
  // Months shown: the period asked for, or (all time) from the project start / first expense to today, at most 5 years.
  const today = new Date().toISOString().slice(0, 10);
  const firstLine = lines.length ? day(lines[lines.length - 1].expense_date)! : today;
  let mFrom = from > '2000-01-01' ? from : [project.startDate ?? firstLine, firstLine].sort()[0];
  const mTo = to < '2999-12-31' ? to : [today, day(lines[0]?.expense_date) ?? today].sort()[1];
  if (mFrom > mTo) mFrom = mTo;
  const months = monthsIn(mFrom, mTo).slice(-60);
  const byMonth = months.map((m) => ({ month: m, total: 0 }));
  for (const l of spentRows) { const m = byMonth.find((x) => x.month === day(l.expense_date)!.slice(0, 7)); if (m) m.total += l.amount; }
  const people = new Map<string, number>();
  for (const l of spentRows) people.set(l.employee, (people.get(l.employee) ?? 0) + l.amount);
  return {
    project, from, to,
    spentInPeriod: spentRows.reduce((s, l) => s + l.amount, 0),
    pendingInPeriod: lines.filter((l) => l.status === 'submitted').reduce((s, l) => s + l.amount, 0),
    cashBookInPeriod: spentRows.filter((l) => l.source === 'cashbook').reduce((s, l) => s + l.amount, 0),
    byMonth,
    byGroup: byGroup(spentRows.map((l) => ({ group: l.cat_group, category: l.category, amount: l.amount }))),
    byPerson: [...people].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total),
    claims,
    lines: lines.map((l) => ({ id: l.id, date: day(l.expense_date), claimId: l.claim_id, claimNo: l.claim_no, title: l.title, employee: l.employee,
      category: l.category, group: l.cat_group, description: l.description, invoiceNo: l.invoice_no || '', amount: l.amount, status: l.status, source: l.source })),
    advances: advances.map((a) => ({ id: a.id, advanceNo: a.claim_no, title: a.title, employee: a.employee, status: a.status, amount: a.total,
      requested: day(a.created_at), disbursed: day(a.paid_at), settleId: a.settle_id || null, settleNo: a.settle_no || '', expenses: a.settle_total ?? null })),
  };
}

export async function projectXlsx(user: PublicUser, id: string, range: { from: string; to: string }) {
  const d = await projectDetail(user, id, range);
  const s = await getSettings();
  const p = d.project;
  const wb = new ExcelJS.Workbook();
  wb.creator = s.companyName;
  const brand = 'FF' + (s.primaryColor || '#008b47').slice(1).toUpperCase();
  const money = '#,##0;[Red]-#,##0';
  const head = (ws: ExcelJS.Worksheet, cols: [string, number][]) => {
    ws.columns = cols.map(([, w]) => ({ width: w }));
    const r = ws.addRow(cols.map(([h]) => h));
    r.eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: brand } }; });
  };

  const sum = wb.addWorksheet('Project');
  sum.columns = [{ width: 26 }, { width: 44 }];
  sum.addRow([`${p.code ? `${p.code} – ` : ''}${p.name}`]).font = { bold: true, size: 14 };
  sum.addRow([`${d.from} to ${d.to}`]).font = { color: { argb: 'FF64748B' } };
  sum.addRow([]);
  const facts: [string, unknown][] = [
    ['Client', p.client], ['Project manager', p.managerName], ['Status', p.status.replace('_', ' ')], ['Start', p.startDate ?? ''], ['End', p.endDate ?? ''],
    [`Budget (${s.currency})`, p.budget ?? ''], [`Spent, all time (${s.currency})`, p.spent], ['Budget used', p.budget ? p.spent / p.budget : ''],
    [`Spent in period (${s.currency})`, d.spentInPeriod], [`Waiting for approval (${s.currency})`, d.pendingInPeriod],
    [`Of which cash book (${s.currency})`, d.cashBookInPeriod], [`Advances outstanding (${s.currency})`, p.advancesOut], ['Description', p.description],
  ];
  for (const [k, v] of facts) {
    const r = sum.addRow([k, v]); r.getCell(1).font = { bold: true };
    if (typeof v === 'number') r.getCell(2).numFmt = k === 'Budget used' ? '0.0%' : money;
  }

  const ws = wb.addWorksheet('Expense lines');
  head(ws, [['Date', 12], ['Claim no', 16], ['Employee', 20], ['Group', 20], ['Category', 20], ['Description', 40], ['Invoice no', 14], ['Status', 11], [`Amount (${s.currency})`, 16]]);
  for (const l of [...d.lines].reverse()) ws.addRow([l.date, l.claimNo, l.employee, l.group, l.category, l.description, l.invoiceNo, l.source === 'cashbook' ? 'cash book' : l.status, l.amount]).getCell(9).numFmt = money;
  const t = ws.addRow(['', '', '', '', '', 'Total spent (approved and paid)', '', '', d.spentInPeriod]); t.font = { bold: true }; t.getCell(9).numFmt = money;

  const cat = wb.addWorksheet('Categories of expense');
  head(cat, [['Catagories', 30], [`Expense (${s.currency})`, 18], ['% Mark', 10]]);
  for (const g of d.byGroup) { const r = cat.addRow([g.name, g.total, g.pct]); r.getCell(2).numFmt = money; r.getCell(3).numFmt = '0.0%'; }

  const adv = wb.addWorksheet('Cash advances');
  head(adv, [['Advance', 16], ['Employee', 20], ['Purpose', 36], ['Status', 11], [`Amount (${s.currency})`, 16], ['Disbursed', 12], ['Settled by', 16], [`Expenses (${s.currency})`, 16]]);
  for (const a of d.advances) {
    const r = adv.addRow([a.advanceNo, a.employee, a.title, a.status === 'paid' ? 'outstanding' : a.status, a.amount, a.disbursed ?? '', a.settleNo, a.expenses ?? '']);
    r.getCell(5).numFmt = money; r.getCell(8).numFmt = money;
  }
  return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), filename: `Project ${p.code || p.name}.xlsx`.replace(/[^\w .()-]+/g, '') };
}
