/* Dashboard numbers, reports and Excel exports. Spending is counted by each item's expense date. */
import ExcelJS from 'exceljs';
import { q } from './db';
import { can } from './http';
import { getSettings } from './settings';
import { listClaims } from './claims';
import { listFunds } from './petty';
import type { Claim, PublicUser } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

/** 'spent' = approved + paid (the real spend), 'paid', 'pending' = submitted, 'all' = everything except draft/cancelled. */
export type Basis = 'spent' | 'paid' | 'pending' | 'all';
const STATUSES: Record<Basis, string[]> = {
  spent: ['approved', 'paid'], paid: ['paid'], pending: ['submitted'], all: ['submitted', 'approved', 'paid', 'rejected'],
};

/** Months (YYYY-MM) from the first to the last day of a period, for the monthly chart. */
export function monthsIn(from: string, to: string) {
  const out: string[] = [];
  let y = Number(from.slice(0, 4)), m = Number(from.slice(5, 7));
  const ey = Number(to.slice(0, 4)), em = Number(to.slice(5, 7));
  while ((y < ey || (y === ey && m <= em)) && out.length < 120) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } }
  return out;
}

/** Cash advance figures for the people this user may see. Outstanding = disbursed and not yet settled. */
async function advanceSummary(all: boolean, userId: string, from: string, to: string) {
  const p: unknown[] = [from, to];
  const who = all ? 'TRUE' : `c.user_id = $${p.push(userId)}`;
  const r = await q<Row>(`SELECT
      count(*) FILTER (WHERE c.status = 'paid')::int AS open_n, COALESCE(sum(c.total) FILTER (WHERE c.status = 'paid'), 0)::numeric AS open_total,
      count(*) FILTER (WHERE c.status IN ('submitted','approved'))::int AS pending_n, COALESCE(sum(c.total) FILTER (WHERE c.status IN ('submitted','approved')), 0)::numeric AS pending_total,
      count(*) FILTER (WHERE c.paid_at::date BETWEEN $1 AND $2)::int AS issued_n, COALESCE(sum(c.total) FILTER (WHERE c.paid_at::date BETWEEN $1 AND $2), 0)::numeric AS issued_total,
      count(*) FILTER (WHERE c.status = 'settled' AND c.settled_at::date BETWEEN $1 AND $2)::int AS settled_n,
      COALESCE(sum(c.total) FILTER (WHERE c.status = 'settled' AND c.settled_at::date BETWEEN $1 AND $2), 0)::numeric AS settled_total,
      count(*) FILTER (WHERE c.status = 'paid' AND COALESCE(c.needed_by, c.paid_at::date) < current_date - 30)::int AS overdue_n
    FROM claims c WHERE c.kind = 'advance' AND ${who}`, p);
  const x = r[0];
  return { outstanding: { count: x.open_n, total: x.open_total }, pending: { count: x.pending_n, total: x.pending_total },
    issued: { count: x.issued_n, total: x.issued_total }, settled: { count: x.settled_n, total: x.settled_total }, overdue: x.overdue_n as number };
}

export async function dashboard(user: PublicUser, range: { from: string; to: string }) {
  const all = can(user, 'report.view_all');
  const { from, to } = range;
  const p: unknown[] = [from, to];
  const scope = all ? 'TRUE' : `c.user_id = $${p.push(user.id)}`;
  // Spending = expense claims only (advances are money lent, counted when their expenses are claimed).
  const [months, cats, years, counts] = await Promise.all([
    q<Row>(`SELECT to_char(i.expense_date, 'YYYY-MM') AS m,
                   COALESCE(sum(i.amount) FILTER (WHERE c.status IN ('approved','paid')), 0)::numeric AS spent,
                   COALESCE(sum(i.amount) FILTER (WHERE c.status = 'submitted'), 0)::numeric AS pending
              FROM claim_items i JOIN claims c ON c.id = i.claim_id
             WHERE c.kind = 'claim' AND i.expense_date BETWEEN $1 AND $2 AND ${scope} GROUP BY 1`, p),
    q<Row>(`SELECT COALESCE(cat.name, 'Uncategorised') AS name, COALESCE(NULLIF(cat.group_name, ''), cat.name, 'Uncategorised') AS grp, sum(i.amount)::numeric AS total, max(cat.yearly_budget) AS budget
              FROM claim_items i JOIN claims c ON c.id = i.claim_id LEFT JOIN categories cat ON cat.id = i.category_id
             WHERE c.kind = 'claim' AND i.expense_date BETWEEN $1 AND $2 AND c.status IN ('approved','paid') AND ${scope} GROUP BY 1, 2 ORDER BY 3 DESC`, p),
    q<Row>(`SELECT EXTRACT(YEAR FROM i.expense_date)::int AS year, sum(i.amount)::numeric AS total, count(DISTINCT c.id)::int AS claims
              FROM claim_items i JOIN claims c ON c.id = i.claim_id
             WHERE c.kind = 'claim' AND c.status IN ('approved','paid') AND ${all ? 'TRUE' : 'c.user_id = $1'} GROUP BY 1 ORDER BY 1 DESC`, all ? [] : [user.id]),
    q<Row>(`SELECT c.status, count(*)::int AS n, COALESCE(sum(c.total),0)::numeric AS total FROM claims c WHERE c.kind = 'claim' AND ${all ? 'TRUE' : 'c.user_id = $1'} GROUP BY 1`, all ? [] : [user.id]),
  ]);
  const byMonth = monthsIn(from, to).map((m) => {
    const r = months.find((x) => x.m === m);
    return { month: m, spent: r?.spent ?? 0, pending: r?.pending ?? 0 };
  });
  const status = Object.fromEntries(counts.map((r) => [r.status, { count: r.n, total: r.total }]));
  const [toApprove, recent, funds, advances] = await Promise.all([
    !(can(user, 'claim.approve') || can(user, 'claim.approve_final') || can(user, 'claim.approve_any')) ? Promise.resolve([]) : listClaims(user, { scope: 'approvals', limit: 100 }),
    listClaims(user, { scope: all ? 'all' : 'mine', limit: 8 }),
    listFunds(user, true),
    advanceSummary(all, user.id, from, to),
  ]);
  return {
    from, to, scope: all ? 'company' : 'mine',
    total: byMonth.reduce((s, m) => s + m.spent, 0),
    pending: byMonth.reduce((s, m) => s + m.pending, 0),
    byMonth, byCategory: cats.map((c) => ({ name: c.name, total: c.total, budget: c.budget })), byGroup: byGroup(cats.map((c) => ({ group: c.grp, category: c.name, amount: c.total }))),
    years: years.map((y) => ({ year: y.year, total: y.total, claims: y.claims })),
    status, advances,
    // "For you to approve" = waiting at a level assigned to this person (named, their role, or the approval team they are in),
    // or their own request they may approve. Admins' override over everyone else's claims is counted separately.
    toApprove: (() => { const mine = toApprove.filter((c) => assignedTo(user, c)); return { count: mine.length, total: mine.reduce((s, c) => s + c.total, 0) }; })(),
    toApproveAll: { count: toApprove.length, total: toApprove.reduce((s, c) => s + c.total, 0) },
    funds, recent,
  };
}

/** Totals by category group with the % mark of the whole, each broken down by category (the cash book's "Categories of expense"). */
export function byGroup(rows: { group: string; category: string; amount: number }[]) {
  const m = new Map<string, { name: string; total: number; count: number; categories: Map<string, number> }>();
  for (const r of rows) {
    const g = m.get(r.group) ?? { name: r.group, total: 0, count: 0, categories: new Map() };
    g.total += r.amount; g.count++; g.categories.set(r.category, (g.categories.get(r.category) ?? 0) + r.amount);
    m.set(r.group, g);
  }
  const all = [...m.values()].reduce((t, g) => t + g.total, 0);
  return [...m.values()].sort((a, b) => b.total - a.total).map((g) => ({
    name: g.name, total: g.total, count: g.count, pct: all ? g.total / all : 0,
    categories: [...g.categories].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total),
  }));
}

/** Is this submitted claim waiting at a level assigned to the user? (Same rule as the approver lists.) */
const assignedTo = (u: PublicUser, c: Claim) => c.userId === u.id
  || c.approverId === u.id || (!!c.approverRole && c.approverRole === u.role) || (!c.approverId && !c.approverRole && can(u, 'claim.approve_final'));

export interface ReportFilter { year: number; month?: number; from?: string; to?: string; basis: Basis; userId?: string; categoryId?: string; projectId?: string }

/** The filter's first and last day (from/to if given, otherwise the month or the whole year). */
export function periodOf(f: ReportFilter) {
  if (f.from || f.to) return { from: f.from ?? '1900-01-01', to: f.to ?? '2999-12-31' };
  if (f.month) return { from: `${f.year}-${String(f.month).padStart(2, '0')}-01`, to: new Date(Date.UTC(f.year, f.month, 0)).toISOString().slice(0, 10) };
  return { from: `${f.year}-01-01`, to: `${f.year}-12-31` };
}

const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export async function reportRows(user: PublicUser, f: ReportFilter) {
  const p: unknown[] = [];
  const v = (x: unknown) => { p.push(x); return `$${p.length}`; };
  const { from, to } = periodOf(f);
  const where = [`c.kind = 'claim'`, `i.expense_date BETWEEN ${v(from)} AND ${v(to)}`, `c.status = ANY(${v(STATUSES[f.basis])})`];
  const uid = can(user, 'report.view_all') ? f.userId : user.id;
  if (uid) where.push(`c.user_id = ${v(uid)}`);
  if (f.categoryId) where.push(`i.category_id = ${v(f.categoryId)}`);
  if (f.projectId) where.push(`i.project_id = ${v(f.projectId)}`);
  return q<Row>(`SELECT i.id, i.expense_date, i.description, i.amount, COALESCE(cat.name, 'Uncategorised') AS category, COALESCE(NULLIF(cat.group_name, ''), cat.name, 'Uncategorised') AS cat_group, cat.yearly_budget, pr.name AS project, c.source,
                        c.id AS claim_id, c.claim_no, c.title, c.status, c.pay_method, c.pay_ref, c.paid_at, c.decided_at,
                        u.name AS employee, u.department, a.name AS approver, f.name AS fund, pm.name AS pay_name
                   FROM claim_items i JOIN claims c ON c.id = i.claim_id JOIN users u ON u.id = c.user_id
                   LEFT JOIN categories cat ON cat.id = i.category_id LEFT JOIN users a ON a.id = c.decided_by LEFT JOIN petty_funds f ON f.id = c.fund_id LEFT JOIN payment_methods pm ON pm.key = c.pay_method LEFT JOIN projects pr ON pr.id = i.project_id
                  WHERE ${where.join(' AND ')} ORDER BY i.expense_date, c.claim_no, i.sort`, p);
}

function group(rows: Row[], key: (r: Row) => string) {
  const m = new Map<string, { name: string; total: number; count: number }>();
  for (const r of rows) {
    const k = key(r);
    const g = m.get(k) ?? { name: k, total: 0, count: 0 };
    g.total += r.amount; g.count++;
    m.set(k, g);
  }
  return [...m.values()].sort((a, b) => b.total - a.total);
}

export async function report(user: PublicUser, f: ReportFilter) {
  const rows = await reportRows(user, f);
  const { from, to } = periodOf(f);
  const byMonth = monthsIn(from, to).map((m) => ({ month: m, total: 0, count: 0 }));
  for (const r of rows) { const m = byMonth.find((x) => x.month === r.expense_date.slice(0, 7)); if (m) { m.total += r.amount; m.count++; } }
  const advances = await advanceRows(user, f);
  const budgets = await q<Row>('SELECT name, yearly_budget FROM categories WHERE yearly_budget IS NOT NULL');
  return {
    total: rows.reduce((s, r) => s + r.amount, 0),
    claims: new Set(rows.map((r) => r.claim_id)).size,
    byMonth,
    byCategory: group(rows, (r) => r.category).map((g) => ({ ...g, budget: budgets.find((b) => b.name === g.name)?.yearly_budget ?? null })),
    byGroup: byGroup(rows.map((r) => ({ group: r.cat_group, category: r.category, amount: r.amount }))),
    byProject: group(rows.filter((r) => r.project), (r) => r.project),
    byEmployee: group(rows, (r) => r.employee),
    byDepartment: group(rows, (r) => r.department || '—'),
    rows: rows.map((r) => ({ id: r.id, date: r.expense_date, claimId: r.claim_id, claimNo: r.claim_no, title: r.title, employee: r.employee, department: r.department,
      category: r.category, group: r.cat_group, project: r.project || '', source: r.source, description: r.description, amount: r.amount, status: r.status })),
    advances: advances.map((a) => ({ id: a.id, advanceNo: a.claim_no, title: a.title, employee: a.employee, status: a.status, amount: a.total,
      requested: a.req_day, disbursed: a.paid_day, settledBy: a.settle_no || '', settleClaimId: a.settle_id || null, expenses: a.settle_total ?? null,
      difference: a.settle_pay ?? null })),
    advanceTotals: {
      issued: advances.filter((a) => a.paid_day).reduce((t, a) => t + a.total, 0),
      outstanding: advances.filter((a) => a.status === 'paid').reduce((t, a) => t + a.total, 0),
      settled: advances.filter((a) => a.status === 'settled').reduce((t, a) => t + a.total, 0),
    },
  };
}

/** Advances requested in the period (by request date), with how each was settled. Same visibility as the report. */
export async function advanceRows(user: PublicUser, f: ReportFilter) {
  const { from, to } = periodOf(f);
  const p: unknown[] = [from, to];
  const where = [`c.kind = 'advance'`, `c.status <> 'draft'`, `COALESCE(c.submitted_at, c.created_at)::date BETWEEN $1 AND $2`];
  const uid = can(user, 'report.view_all') ? f.userId : user.id;
  if (uid) where.push(`c.user_id = $${p.push(uid)}`);
  if (f.projectId) where.push(`c.project_id = $${p.push(f.projectId)}`);
  return q<Row>(`SELECT c.id, c.claim_no, c.title, c.status, c.total, u.name AS employee,
                        to_char(COALESCE(c.submitted_at, c.created_at), 'YYYY-MM-DD') AS req_day, to_char(c.paid_at, 'YYYY-MM-DD') AS paid_day,
                        s.id AS settle_id, s.claim_no AS settle_no, s.total AS settle_total, s.pay_amount AS settle_pay
                   FROM claims c JOIN users u ON u.id = c.user_id
                   LEFT JOIN LATERAL (SELECT x.* FROM claims x WHERE x.advance_id = c.id AND x.status <> 'cancelled' ORDER BY x.created_at DESC LIMIT 1) s ON true
                  WHERE ${where.join(' AND ')} ORDER BY COALESCE(c.submitted_at, c.created_at)`, p);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Excel workbook: Items, Claims (one line each, with payment), By category, and Petty cash ledger lines in the period. */
export async function reportXlsx(user: PublicUser, f: ReportFilter) {
  const s = await getSettings();
  const rows = await reportRows(user, f);
  const { from, to } = periodOf(f);
  const period = f.from || f.to ? `${fmtDay(from)} – ${fmtDay(to)}` : f.month ? `${MONTHS[f.month - 1]} ${f.year}` : String(f.year);
  const wb = new ExcelJS.Workbook();
  wb.creator = s.companyName;
  const money = `#,##0.00`;
  const head = (ws: ExcelJS.Worksheet, title: string, cols: { header: string; key: string; width: number; money?: boolean }[]) => {
    ws.addRow([`${s.companyName} — ${title} — ${period}`]).font = { bold: true, size: 14 };
    ws.addRow([`Currency: ${s.currency} · Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`]).font = { color: { argb: 'FF64748B' } };
    ws.addRow([]);
    const h = ws.addRow(cols.map((c) => c.header));
    h.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    h.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + (s.primaryColor || '#008b47').slice(1).toUpperCase() } }; });
    cols.forEach((c, i) => { ws.getColumn(i + 1).width = c.width; if (c.money) ws.getColumn(i + 1).numFmt = money; });
    ws.views = [{ state: 'frozen', ySplit: 4 }];
  };

  const items = wb.addWorksheet('Expense items');
  head(items, 'Expense items', [
    { header: 'Date', key: 'd', width: 12 }, { header: 'Claim no', key: 'n', width: 16 }, { header: 'Employee', key: 'e', width: 20 },
    { header: 'Department', key: 'dep', width: 16 }, { header: 'Group', key: 'g', width: 20 }, { header: 'Category', key: 'c', width: 20 }, { header: 'Project', key: 'p', width: 16 },
    { header: 'Description', key: 'x', width: 40 }, { header: 'Amount', key: 'a', width: 14, money: true }, { header: 'Status', key: 's', width: 11 }, { header: 'Approved by', key: 'ap', width: 18 },
    { header: 'Paid by', key: 'pm', width: 22 },
  ]);
  for (const r of rows) {
    items.addRow([r.expense_date, r.claim_no, r.employee, r.department, r.cat_group, r.category, r.project || '', r.description, r.amount, r.status, r.approver || '',
      r.pay_method ? `${r.pay_name || r.pay_method}${r.fund ? ' · ' + r.fund : ''}` : '']);
  }
  const tr = items.addRow(['', '', '', '', '', '', '', 'TOTAL', rows.reduce((t, r) => t + r.amount, 0)]);
  tr.font = { bold: true };

  const claims = wb.addWorksheet('Claims');
  head(claims, 'Claims', [
    { header: 'Claim no', key: 'n', width: 16 }, { header: 'Title', key: 't', width: 32 }, { header: 'Employee', key: 'e', width: 20 },
    { header: 'Amount in period', key: 'a', width: 16, money: true }, { header: 'Status', key: 's', width: 11 }, { header: 'Approved', key: 'ad', width: 12 },
    { header: 'Paid', key: 'pd', width: 12 }, { header: 'Method', key: 'm', width: 14 }, { header: 'Reference', key: 'r', width: 18 },
  ]);
  const byClaim = new Map<string, Row & { sum: number }>();
  for (const r of rows) { const c = byClaim.get(r.claim_id) ?? { ...r, sum: 0 }; c.sum += r.amount; byClaim.set(r.claim_id, c); }
  for (const c of byClaim.values()) {
    claims.addRow([c.claim_no, c.title, c.employee, c.sum, c.status, c.decided_at ? new Date(c.decided_at).toISOString().slice(0, 10) : '',
      c.paid_at ? new Date(c.paid_at).toISOString().slice(0, 10) : '', c.pay_name || c.pay_method || '', c.pay_ref || '']);
  }

  const cat = wb.addWorksheet('Categories of expense');
  head(cat, 'Categories of expense', [{ header: 'Catagories', key: 'c', width: 30 }, { header: 'Items', key: 'n', width: 8 }, { header: 'Expense', key: 't', width: 16, money: true }, { header: '% Mark', key: 'p', width: 10 }]);
  const groups = byGroup(rows.map((r) => ({ group: r.cat_group, category: r.category, amount: r.amount })));
  for (const g of groups) { const r = cat.addRow([g.name, g.count, g.total, g.pct]); r.font = { bold: true }; r.getCell(4).numFmt = '0.0%'; }
  const gt = cat.addRow(['Total', rows.length, rows.reduce((t, r) => t + r.amount, 0), 1]); gt.font = { bold: true }; gt.getCell(4).numFmt = '0%';
  cat.addRow([]);
  for (const g of groups.filter((x) => x.categories.length > 1 || x.categories[0]?.name !== x.name)) {
    cat.addRow([g.name]).font = { bold: true, italic: true };
    for (const c of g.categories) { const r = cat.addRow([`   ${c.name}`, '', c.total, g.total ? c.total / g.total : 0]); r.getCell(4).numFmt = '0.0%'; }
  }

  const projRows = rows.filter((r) => r.project);
  if (projRows.length) {
    const pj = wb.addWorksheet('By project');
    head(pj, 'Project expenses', [{ header: 'Project', key: 'p', width: 22 }, { header: 'Date', key: 'd', width: 12 }, { header: 'Description of Transaction', key: 'x', width: 42 }, { header: 'Claim no', key: 'n', width: 16 }, { header: 'Total', key: 't', width: 16, money: true }]);
    for (const g of group(projRows, (r) => r.project)) {
      for (const r of projRows.filter((x) => x.project === g.name)) pj.addRow([g.name, r.expense_date, r.description, r.claim_no, r.amount]);
      pj.addRow(['', '', `Total ${g.name}`, '', g.total]).font = { bold: true };
    }
  }

  const emp = wb.addWorksheet('By employee');
  head(emp, 'Totals by employee', [{ header: 'Employee', key: 'e', width: 26 }, { header: 'Items', key: 'n', width: 8 }, { header: 'Total', key: 't', width: 16, money: true }]);
  for (const g of group(rows, (r) => r.employee)) emp.addRow([g.name, g.count, g.total]);

  const adv = await advanceRows(user, f);
  if (adv.length) {
    const ws = wb.addWorksheet('Cash advances');
    head(ws, 'Cash advances', [
      { header: 'Advance no', key: 'n', width: 16 }, { header: 'Requested', key: 'r', width: 12 }, { header: 'Employee', key: 'e', width: 20 },
      { header: 'Purpose', key: 'p', width: 32 }, { header: 'Amount', key: 'a', width: 14, money: true }, { header: 'Status', key: 's', width: 11 },
      { header: 'Disbursed', key: 'd', width: 12 }, { header: 'Settled by claim', key: 'c', width: 16 }, { header: 'Expenses', key: 'x', width: 14, money: true },
      { header: 'Company paid (+) / returned (−)', key: 'm', width: 22, money: true },
    ]);
    for (const a of adv) ws.addRow([a.claim_no, a.req_day, a.employee, a.title, a.total, a.status === 'paid' ? 'outstanding' : a.status, a.paid_day || '', a.settle_no || '', a.settle_total ?? null, a.settle_pay ?? null]);
  }
  if (can(user, 'report.view_all') && (can(user, 'petty.view') || can(user, 'petty.manage'))) {
    const pt = await q<Row>(`SELECT t.*, pf.name AS fund, c.claim_no FROM petty_txns t JOIN petty_funds pf ON pf.id = t.fund_id LEFT JOIN claims c ON c.id = t.claim_id
                              WHERE t.txn_date BETWEEN $1 AND $2 ORDER BY pf.name, t.txn_date, t.created_at`, [from, to]);
    const ws = wb.addWorksheet('Petty cash');
    head(ws, 'Petty cash movements', [
      { header: 'Fund', key: 'f', width: 20 }, { header: 'Date', key: 'd', width: 12 }, { header: 'Type', key: 'k', width: 10 },
      { header: 'Claim no', key: 'c', width: 16 }, { header: 'Note', key: 'n', width: 44 }, { header: 'In', key: 'i', width: 14, money: true },
      { header: 'Out', key: 'o', width: 14, money: true }, { header: 'By', key: 'b', width: 18 },
    ]);
    for (const t of pt) ws.addRow([t.fund, t.txn_date, t.kind, t.claim_no || '', t.note, t.amount > 0 ? t.amount : null, t.amount < 0 ? -t.amount : null, t.created_by_name]);
  }
  return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), filename: `expenses-${f.from || f.to ? `${from}_to_${to}` : f.month ? `${f.year}-${String(f.month).padStart(2, '0')}` : f.year}.xlsx` };
}

/** Attachments (names only) of the claims in a report, for the monthly ZIP the browser builds. */
export async function reportAttachments(user: PublicUser, f: ReportFilter) {
  const rows = await reportRows(user, f);
  const ids = [...new Set(rows.map((r) => r.claim_id))];
  if (!ids.length) return [];
  // month = the claim's first expense month inside the period, used for folders in the ZIP.
  const firstDay = new Map<string, string>();
  for (const r of rows) if (!firstDay.has(r.claim_id) || r.expense_date < firstDay.get(r.claim_id)!) firstDay.set(r.claim_id, r.expense_date);
  const at = await q<Row>(`SELECT t.id, t.claim_id, t.filename, t.mime, t.size, c.claim_no, u.name AS employee FROM attachments t JOIN claims c ON c.id = t.claim_id JOIN users u ON u.id = c.user_id
                            WHERE t.claim_id = ANY($1) ORDER BY c.claim_no, t.created_at`, [ids]);
  return at.map((a) => ({ id: a.id, filename: a.filename, mime: a.mime, size: a.size, claimNo: a.claim_no, employee: a.employee, month: (firstDay.get(a.claim_id) || '').slice(0, 7) }));
}

export async function ledgerXlsx(fundName: string, currency: string, txns: { txnDate: string; kind: string; claimNo: string; note: string; amount: number; balance?: number; createdByName: string }[], opening: number) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Ledger');
  ws.addRow([`Petty cash ledger — ${fundName} (${currency})`]).font = { bold: true, size: 14 };
  ws.addRow([]);
  const h = ws.addRow(['Date', 'Type', 'Claim no', 'Note', 'In', 'Out', 'Balance', 'By']);
  h.font = { bold: true };
  ws.addRow(['', 'opening', '', 'Opening balance', null, null, opening, '']);
  for (const t of txns) ws.addRow([t.txnDate, t.kind, t.claimNo, t.note, t.amount > 0 ? t.amount : null, t.amount < 0 ? -t.amount : null, t.balance, t.createdByName]);
  [12, 10, 16, 48, 14, 14, 14, 18].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  [5, 6, 7].forEach((c) => { ws.getColumn(c).numFmt = '#,##0.00'; });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
