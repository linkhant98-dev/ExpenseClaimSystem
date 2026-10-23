/* The monthly Cash Book, in the format of the "Sept 2026 Cashbook.xlsx" the company already keeps:
   Date | Description of Transaction | Debit (+) | Credit (−) | Balance, from the opening balance to the closing balance,
   plus "Categories of expense" (group totals and % mark), "Cash income" and one list per project.
   Expenses paid straight from cash are recorded here (a claim with source 'cashbook', already paid) so they also count
   in the dashboard and reports like any other expense. */
import ExcelJS from 'exceljs';
import { one, q, tx, type Db } from './db';
import { HttpError } from './http';
import { canSeeFund, canUseFund, fundBalance, getFund } from './petty';
import { getSettings } from './settings';
import type { PublicUser } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthRange = (month: string) => {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new HttpError(400, 'bad_month', 'Month must look like 2026-09.');
  const y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
  return { from: `${month}-01`, to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10), label: `${MONTHS[m - 1]} ${y}`, short: `${MONTHS[m - 1].slice(0, 4).replace(/(?<=^Sep)t$/, 't')} ${y}` };
};

export interface CashRow {
  id: string; date: string; description: string; debit: number | null; credit: number | null; balance: number;
  kind: string; claimId: string | null; claimNo: string; source: 'cashbook' | 'claim' | ''; claimKind: 'claim' | 'advance' | '';
  category: string; group: string; project: string; by: string; receipts: number;
}

export async function cashbook(user: PublicUser, fundId: string, month: string) {
  const fund = await getFund(fundId);
  if (!canSeeFund(user, fund)) throw new HttpError(403, 'forbidden', 'You cannot open this cash book.');
  const { from, to, label } = monthRange(month);
  const opening = (await one<{ b: number }>('SELECT COALESCE(sum(amount),0)::numeric AS b FROM petty_txns WHERE fund_id = $1 AND txn_date < $2', [fundId, from]))!.b;
  const txns = await q<Row>(`
    SELECT t.*, c.claim_no, c.title, c.source, c.kind AS claim_kind, c.advance_id, u.name AS person,
           (SELECT count(*)::int FROM attachments a WHERE a.claim_id = c.id) AS receipts,
           (SELECT CASE WHEN count(DISTINCT i.category_id) <= 1 THEN max(cat.name) ELSE 'Several' END FROM claim_items i LEFT JOIN categories cat ON cat.id = i.category_id WHERE i.claim_id = c.id) AS category,
           (SELECT CASE WHEN count(DISTINCT cat.group_name) <= 1 THEN max(cat.group_name) ELSE 'Several categories' END FROM claim_items i LEFT JOIN categories cat ON cat.id = i.category_id WHERE i.claim_id = c.id) AS cat_group,
           (SELECT string_agg(DISTINCT p.name, ', ') FROM claim_items i JOIN projects p ON p.id = i.project_id WHERE i.claim_id = c.id) AS project
      FROM petty_txns t LEFT JOIN claims c ON c.id = t.claim_id LEFT JOIN users u ON u.id = c.user_id
     WHERE t.fund_id = $1 AND t.txn_date BETWEEN $2 AND $3 ORDER BY t.txn_date, t.created_at`, [fundId, from, to]);

  let bal = opening;
  const rows: CashRow[] = txns.map((t) => {
    bal = Math.round((bal + t.amount) * 100) / 100;
    const description = t.source === 'cashbook' ? t.title
      : t.kind === 'topup' ? (t.note && t.note !== 'Opening balance' ? `Cash Income – ${t.note}` : t.note === 'Opening balance' ? 'Opening Balance' : 'Cash Income')
      : t.claim_kind === 'advance' ? `Cash advance ${t.claim_no} – ${t.person} – ${t.title}`
      : t.claim_no ? `${t.advance_id ? 'Advance settlement' : 'Claim'} ${t.claim_no} – ${t.person} – ${t.title}` : t.note;
    return {
      id: t.id, date: t.txn_date, description, debit: t.amount > 0 ? t.amount : null, credit: t.amount < 0 ? -t.amount : null, balance: bal,
      kind: t.kind, claimId: t.claim_id, claimNo: t.claim_no || '', source: t.claim_id ? t.source : '', claimKind: t.claim_kind || '',
      category: t.claim_kind === 'claim' ? t.category || '' : '', group: t.claim_kind === 'claim' ? t.cat_group || '' : '', project: t.project || '',
      by: t.created_by_name, receipts: t.receipts ?? 0,
    };
  });
  const totalDebit = rows.reduce((s, r) => s + (r.debit ?? 0), 0), totalCredit = rows.reduce((s, r) => s + (r.credit ?? 0), 0);

  /* Categories of expense: every expense paid out of this cash book in the month, by group and category. Claims paid
     with cash count by their items; advance money and settlement differences are shown on their own lines, so the
     summary adds up to the total credit. */
  const items = await q<Row>(`
    SELECT COALESCE(cat.group_name, 'Uncategorised') AS grp, COALESCE(cat.name, 'Uncategorised') AS cat, sum(i.amount)::numeric AS total, count(*)::int AS n
      FROM petty_txns t JOIN claims c ON c.id = t.claim_id JOIN claim_items i ON i.claim_id = c.id LEFT JOIN categories cat ON cat.id = i.category_id
     WHERE t.fund_id = $1 AND t.txn_date BETWEEN $2 AND $3 AND t.kind = 'payout' AND c.kind = 'claim' AND c.advance_id IS NULL
     GROUP BY 1, 2 ORDER BY 1, 3 DESC`, [fundId, from, to]);
  const extra = [
    { grp: 'Cash advances', cat: 'Cash advances paid out', total: rows.filter((r) => r.credit && r.claimKind === 'advance').reduce((s, r) => s + r.credit!, 0) },
    { grp: 'Cash advances', cat: 'Advance settlement (difference paid)', total: rows.filter((r) => r.credit && r.claimKind === 'claim' && r.kind === 'payout' && r.description.startsWith('Advance settlement')).reduce((s, r) => s + r.credit!, 0) },
    { grp: 'Adjustments', cat: 'Cash count adjustments', total: rows.filter((r) => r.credit && r.kind === 'adjust').reduce((s, r) => s + r.credit!, 0) },
  ].filter((x) => x.total > 0);
  const groupsMap = new Map<string, { group: string; total: number; categories: { name: string; total: number; count: number }[] }>();
  for (const r of [...items, ...extra.map((x) => ({ ...x, n: 0 }))]) {
    const g = groupsMap.get(r.grp) ?? { group: r.grp, total: 0, categories: [] as { name: string; total: number; count: number }[] };
    g.total += r.total; g.categories.push({ name: r.cat, total: r.total, count: r.n });
    groupsMap.set(r.grp, g);
  }
  const catTotal = [...groupsMap.values()].reduce((s, g) => s + g.total, 0);
  const groups = [...groupsMap.values()].sort((a, b) => b.total - a.total).map((g) => ({ ...g, pct: catTotal ? g.total / catTotal : 0 }));

  // Cash income: the opening balance, then each top-up.
  const income = [{ date: from, label: `${day(from)} (Opening balance)`, amount: opening }, ...rows.filter((r) => r.kind === 'topup').map((r) => ({ date: r.date, label: r.description, amount: r.debit! }))];

  // One list per project.
  const projRows = await q<Row>(`
    SELECT p.name AS project, i.expense_date, i.description, i.amount
      FROM petty_txns t JOIN claims c ON c.id = t.claim_id JOIN claim_items i ON i.claim_id = c.id JOIN projects p ON p.id = i.project_id
     WHERE t.fund_id = $1 AND t.txn_date BETWEEN $2 AND $3 AND t.kind = 'payout' ORDER BY p.name, i.expense_date`, [fundId, from, to]);
  const projects = new Map<string, { name: string; total: number; rows: { date: string; description: string; amount: number }[] }>();
  for (const r of projRows) {
    const p = projects.get(r.project) ?? { name: r.project, total: 0, rows: [] as { date: string; description: string; amount: number }[] };
    p.rows.push({ date: r.expense_date, description: r.description, amount: r.amount }); p.total += r.amount;
    projects.set(r.project, p);
  }

  return {
    fund, month, label, from, to, opening, rows, totalDebit, totalCredit, closing: Math.round((opening + totalDebit - totalCredit) * 100) / 100,
    groups, categoryTotal: catTotal, income, incomeTotal: income.reduce((s, i) => s + i.amount, 0), projects: [...projects.values()],
    canWrite: canUseFund(user, fund),
  };
}
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC' }).replace(/ /g, '-');

/* ---------- writing: expenses paid straight from the cash ---------- */
export interface CashExpenseIn { date: string; description: string; categoryId: string | null; projectId: string | null; amount: number }

async function cashNo(db: Db, date: string) {
  // CB-202609-001: numbered per month, like the monthly cash book.
  const ym = date.slice(0, 7).replace('-', '');
  for (let i = 0; i < 1000; i++) {
    const r = await one<{ n: number }>(`INSERT INTO claim_counters (scope, n) VALUES ($1, 1) ON CONFLICT (scope) DO UPDATE SET n = claim_counters.n + 1 RETURNING n`, [`cashbook:${ym}`], db);
    const no = `CB-${ym}-${String(r!.n).padStart(3, '0')}`;
    if (!(await one('SELECT 1 FROM claims WHERE claim_no = $1', [no], db))) return no;
  }
  throw new HttpError(500, 'claim_no', 'Could not number the cash book entry.');
}

async function lockFund(db: Db, user: PublicUser, fundId: string) {
  const f = await one<Row>('SELECT * FROM petty_funds WHERE id = $1 FOR UPDATE', [fundId], db);
  if (!f) throw new HttpError(404, 'not_found', 'Fund not found.');
  if (!canUseFund(user, { custodianId: f.custodian_id })) throw new HttpError(403, 'forbidden', 'Only the custodian or finance can write in this cash book.');
  if (!f.active) throw new HttpError(409, 'closed', 'This fund is closed.');
  return f;
}

export async function recordCashExpense(user: PublicUser, fundId: string, b: CashExpenseIn) {
  return tx(async (db) => {
    await lockFund(db, user, fundId);
    const bal = await fundBalance(fundId, db);
    if (b.amount > bal) throw new HttpError(409, 'insufficient', `Not enough cash: the balance is ${bal.toLocaleString()}. Record the cash income first.`);
    await db.query('SELECT pg_advisory_xact_lock(825002)');
    const no = await cashNo(db, b.date);
    const paidAt = `${b.date}T12:00:00+06:30`;
    const c = (await one<Row>(`INSERT INTO claims (claim_no, source, user_id, title, status, total, submitted_at, decided_at, decided_by, paid_at, paid_by, pay_method, fund_id, pay_amount)
                               VALUES ($1,'cashbook',$2,$3,'paid',$4,$5,$5,$2,$5,$2,'petty_cash',$6,$4) RETURNING id`, [no, user.id, b.description.trim(), b.amount, paidAt, fundId], db))!;
    await q('INSERT INTO claim_items (claim_id, expense_date, category_id, project_id, description, amount) VALUES ($1,$2,$3,$4,$5,$6)', [c.id, b.date, b.categoryId, b.projectId, b.description.trim(), b.amount], db);
    await q(`INSERT INTO petty_txns (fund_id, kind, amount, claim_id, txn_date, note, created_by, created_by_name) VALUES ($1,'payout',$2,$3,$4,$5,$6,$7)`,
      [fundId, -b.amount, c.id, b.date, b.description.trim(), user.id, user.name], db);
    await q(`INSERT INTO claim_events (claim_id, user_id, user_name, action) VALUES ($1,$2,$3,'Recorded in the cash book')`, [c.id, user.id, user.name], db);
    return c.id as string;
  });
}

export async function updateCashExpense(user: PublicUser, claimId: string, b: CashExpenseIn) {
  await tx(async (db) => {
    const c = await one<Row>(`SELECT * FROM claims WHERE id = $1 AND source = 'cashbook'`, [claimId], db);
    if (!c) throw new HttpError(404, 'not_found', 'Cash book entry not found.');
    await lockFund(db, user, c.fund_id);
    const bal = await fundBalance(c.fund_id, db);
    if (b.amount - c.total > bal) throw new HttpError(409, 'insufficient', `Not enough cash: the balance is ${bal.toLocaleString()}.`);
    const paidAt = `${b.date}T12:00:00+06:30`;
    await q(`UPDATE claims SET title = $2, total = $3, pay_amount = $3, submitted_at = $4, decided_at = $4, paid_at = $4, updated_at = now() WHERE id = $1`, [claimId, b.description.trim(), b.amount, paidAt], db);
    await q(`UPDATE claim_items SET expense_date = $2, category_id = $3, project_id = $4, description = $5, amount = $6 WHERE claim_id = $1`, [claimId, b.date, b.categoryId, b.projectId, b.description.trim(), b.amount], db);
    await q(`UPDATE petty_txns SET amount = $2, txn_date = $3, note = $4 WHERE claim_id = $1 AND kind = 'payout'`, [claimId, -b.amount, b.date, b.description.trim()], db);
    await q(`INSERT INTO claim_events (claim_id, user_id, user_name, action) VALUES ($1,$2,$3,'Cash book entry changed')`, [claimId, user.id, user.name], db);
  });
}

/** A line entered by mistake: removed from the book (and the cash goes back into the balance). */
export async function deleteCashExpense(user: PublicUser, claimId: string) {
  await tx(async (db) => {
    const c = await one<Row>(`SELECT * FROM claims WHERE id = $1 AND source = 'cashbook'`, [claimId], db);
    if (!c) throw new HttpError(404, 'not_found', 'Cash book entry not found.');
    await lockFund(db, user, c.fund_id);
    await q('DELETE FROM petty_txns WHERE claim_id = $1', [claimId], db);
    await q('DELETE FROM claims WHERE id = $1', [claimId], db);
  });
}

/* ---------- Excel: the same 4 sheets as the company's cash book ---------- */
export async function cashbookXlsx(user: PublicUser, fundId: string, month: string) {
  const b = await cashbook(user, fundId, month);
  const s = await getSettings();
  const { label } = monthRange(month);
  const monthWord = label.split(' ')[0].slice(0, 4).replace(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Oct|Nov|Dec).*/, '$1');
  const brand = 'FF' + (s.primaryColor || '#008b47').slice(1).toUpperCase();
  const wb = new ExcelJS.Workbook();
  wb.creator = s.companyName;
  const money = '#,##0;[Red]-#,##0';
  const thin = { style: 'thin' as const, color: { argb: 'FFD0D7D3' } };
  const box = (c: ExcelJS.Cell) => { c.border = { top: thin, left: thin, bottom: thin, right: thin }; };
  const head = (r: ExcelJS.Row) => r.eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: brand } }; box(c); c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; });

  // 1. "Sept Cashbook"
  const cb = wb.addWorksheet(`${monthWord} Cashbook`);
  cb.columns = [{ width: 3 }, { width: 13 }, { width: 46 }, { width: 15 }, { width: 15 }, { width: 15 }];
  cb.mergeCells('B1:F1');
  const t = cb.getCell('B1'); t.value = `Cash Book(${label})`; t.font = { bold: true, size: 14 }; t.alignment = { horizontal: 'center' };
  head(cb.getRow(2)); cb.getRow(2).values = ['', 'Date', 'Description of Transaction', 'Debit   (+)', 'Credit (-)', 'Balance']; head(cb.getRow(2));
  cb.addRow(['', new Date(`${b.from}T00:00:00Z`), 'Opening Balance', b.opening, null, b.opening]);
  for (const r of b.rows) {
    const n = cb.rowCount + 1;
    cb.addRow(['', new Date(`${r.date}T00:00:00Z`), r.description + (r.project ? ` (${r.project})` : ''), r.debit, r.credit !== null ? -r.credit : null, { formula: `F${n - 1}+D${n}+E${n}`, result: r.balance }]);
  }
  const last = cb.rowCount;
  const tot = cb.addRow(['', '', 'Total / Closing balance', { formula: `SUM(D3:D${last})`, result: b.opening + b.totalDebit }, { formula: `SUM(E4:E${last})`, result: -b.totalCredit }, { formula: `F${last}`, result: b.closing }]);
  tot.font = { bold: true };
  for (let i = 3; i <= cb.rowCount; i++) {
    const row = cb.getRow(i);
    row.getCell(2).numFmt = 'd-mmm-yy';
    [4, 5, 6].forEach((k) => { row.getCell(k).numFmt = money; });
    for (let k = 2; k <= 6; k++) box(row.getCell(k));
  }
  cb.views = [{ state: 'frozen', ySplit: 2 }];

  // 2. "Categories of expense": one column per category under its group, amounts listed, totals; summary with % mark.
  const ce = wb.addWorksheet('Categories of expense');
  const cats: { group: string; name: string; amounts: number[] }[] = [];
  const itemRows = await q<Row>(`
    SELECT COALESCE(cat.group_name, 'Uncategorised') AS grp, COALESCE(cat.name, 'Uncategorised') AS cat, i.amount
      FROM petty_txns t JOIN claims c ON c.id = t.claim_id JOIN claim_items i ON i.claim_id = c.id LEFT JOIN categories cat ON cat.id = i.category_id
     WHERE t.fund_id = $1 AND t.txn_date BETWEEN $2 AND $3 AND t.kind = 'payout' AND c.kind = 'claim' AND c.advance_id IS NULL
     ORDER BY cat.sort NULLS LAST, cat.name, t.txn_date, t.created_at`, [fundId, b.from, b.to]);
  for (const r of itemRows) {
    let c = cats.find((x) => x.group === r.grp && x.name === r.cat);
    if (!c) { c = { group: r.grp, name: r.cat, amounts: [] }; cats.push(c); }
    c.amounts.push(r.amount);
  }
  for (const g of b.groups.filter((x) => ['Cash advances', 'Adjustments'].includes(x.group))) for (const c of g.categories) cats.push({ group: g.group, name: c.name, amounts: [c.total] });
  const colOf = (i: number) => ce.getColumn(i + 2).letter;
  ce.mergeCells(2, 2, 2, Math.max(2, cats.length + 1));
  const ttl = ce.getCell(2, 2); ttl.value = `Categories of Office Expense (${label})`; ttl.font = { bold: true, size: 13 }; ttl.alignment = { horizontal: 'center' };
  // group header row (merged over its categories) and category row
  let i = 0;
  while (i < cats.length) {
    let j = i; while (j + 1 < cats.length && cats[j + 1].group === cats[i].group) j++;
    if (j > i) ce.mergeCells(3, i + 2, 3, j + 2);
    ce.getCell(3, i + 2).value = cats[i].group;
    i = j + 1;
  }
  cats.forEach((c, k) => { ce.getCell(4, k + 2).value = c.name; ce.getColumn(k + 2).width = 16; });
  head(ce.getRow(3)); head(ce.getRow(4));
  const maxLen = Math.max(1, ...cats.map((c) => c.amounts.length));
  for (let r = 0; r < maxLen; r++) cats.forEach((c, k) => { const cell = ce.getCell(5 + r, k + 2); if (c.amounts[r] !== undefined) cell.value = c.amounts[r]; cell.numFmt = money; box(cell); });
  const totRow = 5 + maxLen;
  cats.forEach((c, k) => { const cell = ce.getCell(totRow, k + 2); cell.value = { formula: `SUM(${colOf(k)}5:${colOf(k)}${totRow - 1})`, result: c.amounts.reduce((a, x) => a + x, 0) }; cell.font = { bold: true }; cell.numFmt = money; box(cell); });
  ce.getCell(totRow, 1).value = 'Total'; ce.getCell(totRow, 1).font = { bold: true }; ce.getColumn(1).width = 8;
  // Summary to the right: group totals with % mark, then sub-totals for groups with several categories.
  const sc = cats.length + 3;
  ce.getColumn(sc).width = 30; ce.getColumn(sc + 1).width = 16; ce.getColumn(sc + 2).width = 10;
  ['Catagories', `Expense (${s.currency})`, ' % Mark'].forEach((h, k) => { ce.getCell(3, sc + k).value = h; });
  head(ce.getRow(3));
  let sr = 4;
  for (const g of b.groups) {
    ce.getCell(sr, sc).value = g.group; ce.getCell(sr, sc + 1).value = g.total; ce.getCell(sr, sc + 1).numFmt = money;
    ce.getCell(sr, sc + 2).value = g.pct; ce.getCell(sr, sc + 2).numFmt = '0.0%';
    [0, 1, 2].forEach((k) => box(ce.getCell(sr, sc + k))); sr++;
  }
  ce.getCell(sr, sc).value = 'Total'; ce.getCell(sr, sc + 1).value = b.categoryTotal; ce.getCell(sr, sc + 1).numFmt = money; ce.getCell(sr, sc + 2).value = 1; ce.getCell(sr, sc + 2).numFmt = '0%';
  [0, 1, 2].forEach((k) => { box(ce.getCell(sr, sc + k)); ce.getCell(sr, sc + k).font = { bold: true }; });
  sr += 2;
  for (const g of b.groups.filter((x) => x.categories.length > 1)) {
    for (const c of g.categories) { ce.getCell(sr, sc).value = c.name; ce.getCell(sr, sc + 1).value = c.total; ce.getCell(sr, sc + 1).numFmt = money; box(ce.getCell(sr, sc)); box(ce.getCell(sr, sc + 1)); sr++; }
    ce.getCell(sr, sc).value = `Total ${g.group}`; ce.getCell(sr, sc + 1).value = g.total; ce.getCell(sr, sc + 1).numFmt = money;
    ce.getCell(sr, sc).font = { bold: true }; ce.getCell(sr, sc + 1).font = { bold: true }; box(ce.getCell(sr, sc)); box(ce.getCell(sr, sc + 1));
    sr += 2;
  }

  // 3. "Cash income"
  const ci = wb.addWorksheet('Cash income');
  ci.columns = [{ width: 6 }, { width: 34 }, { width: 16 }];
  ci.mergeCells('A1:C1'); ci.getCell('A1').value = `Catagories of Office ${label} income`; ci.getCell('A1').font = { bold: true, size: 13 };
  ci.getRow(2).values = ['No.', 'Date', 'Cash Income']; head(ci.getRow(2));
  b.income.forEach((x, k) => {
    const r = ci.addRow([k + 1, k === 0 ? x.label : new Date(`${x.date}T00:00:00Z`), x.amount]);
    if (k) r.getCell(2).numFmt = 'd-mmm-yy';
    r.getCell(3).numFmt = money; [1, 2, 3].forEach((n) => box(r.getCell(n)));
  });
  const it = ci.addRow(['', 'Total', { formula: `SUM(C3:C${ci.rowCount})`, result: b.incomeTotal }]); it.font = { bold: true }; it.getCell(3).numFmt = money;

  // 4. One sheet per project
  for (const p of b.projects) {
    const ws = wb.addWorksheet(p.name.slice(0, 31).replace(/[\\/*?:[\]]/g, ' '));
    ws.columns = [{ width: 13 }, { width: 44 }, { width: 16 }];
    ws.mergeCells('A1:C1'); ws.getCell('A1').value = p.name; ws.getCell('A1').font = { bold: true, size: 13 };
    ws.getRow(2).values = ['Date', 'Description of Transaction', `Total (${s.currency})`]; head(ws.getRow(2));
    for (const r of p.rows) { const row = ws.addRow([new Date(`${r.date}T00:00:00Z`), r.description, r.amount]); row.getCell(1).numFmt = 'd-mmm-yy'; row.getCell(3).numFmt = money; [1, 2, 3].forEach((n) => box(row.getCell(n))); }
    const pt = ws.addRow(['', 'Total', { formula: `SUM(C3:C${ws.rowCount})`, result: p.total }]); pt.font = { bold: true }; pt.getCell(3).numFmt = money;
  }
  return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), filename: `${label} Cashbook - ${b.fund.name}.xlsx`.replace(/[^\w .()-]+/g, '') };
}
