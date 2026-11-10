/* Insights: deeper analytics over expense claims, cash advances, approvals, budgets, projects and petty cash.
   Spending = approved and paid expense lines, by expense date (the same rule as Reports and the Dashboard).
   Company-wide for people who can see company reports; everyone else sees their own figures. */
import ExcelJS from 'exceljs';
import { q } from './db';
import { can } from './http';
import { monthsIn } from './reports';
import { getSettings } from './settings';
import type { PublicUser } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

export interface InsightFilter { from: string; to: string; department?: string; projectId?: string; group?: string }

const DAY = 86400e3;
const iso = (d: Date) => d.toISOString().slice(0, 10);
/** The period of the same length just before (e.g. Oct → Sep, Q3 → Q2, this year → last year). */
export function previousPeriod(from: string, to: string) {
  const f = new Date(`${from}T00:00:00Z`), t = new Date(`${to}T00:00:00Z`);
  const days = Math.round((t.getTime() - f.getTime()) / DAY) + 1;
  // Whole calendar months/years compare with the same months before; otherwise the same number of days.
  if (f.getUTCDate() === 1 && new Date(t.getTime() + DAY).getUTCDate() === 1) {
    const months = (t.getUTCFullYear() - f.getUTCFullYear()) * 12 + t.getUTCMonth() - f.getUTCMonth() + 1;
    const pf = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() - months, 1));
    return { from: iso(pf), to: iso(new Date(f.getTime() - DAY)) };
  }
  return { from: iso(new Date(f.getTime() - days * DAY)), to: iso(new Date(f.getTime() - DAY)) };
}
const lastYear = (d: string) => `${Number(d.slice(0, 4)) - 1}${d.slice(4)}`;
const pct = (a: number, b: number) => (b ? (a - b) / b : null);

export async function insights(user: PublicUser, f: InsightFilter) {
  const company = can(user, 'report.view_all');
  const s = await getSettings();
  const prev = previousPeriod(f.from, f.to);

  /* Filters shared by the spending queries ($1..). `scope(p)` adds them to a parameter list. */
  const scope = (p: unknown[], alias = { c: 'c', u: 'u', i: 'i', cat: 'cat' }) => {
    const w: string[] = [];
    const v = (x: unknown) => `$${p.push(x)}`;
    if (!company) w.push(`${alias.c}.user_id = ${v(user.id)}`);
    if (f.department) w.push(`${alias.u}.department = ${v(f.department)}`);
    if (f.projectId) w.push(`${alias.i}.project_id = ${v(f.projectId)}`);
    if (f.group) w.push(`COALESCE(NULLIF(${alias.cat}.group_name, ''), ${alias.cat}.name, 'Uncategorised') = ${v(f.group)}`);
    return w.length ? ` AND ${w.join(' AND ')}` : '';
  };
  const LINES = `FROM claim_items i JOIN claims c ON c.id = i.claim_id JOIN users u ON u.id = c.user_id LEFT JOIN categories cat ON cat.id = i.category_id`;
  const SPENT = `c.kind = 'claim' AND c.status IN ('approved','paid')`;
  const GROUP = `COALESCE(NULLIF(cat.group_name, ''), cat.name, 'Uncategorised')`;
  const sumBetween = async (from: string, to: string) => {
    const p: unknown[] = [from, to];
    const r = (await q<Row>(`SELECT COALESCE(sum(i.amount),0)::numeric AS total, count(DISTINCT c.id)::int AS claims, count(*)::int AS lines
      ${LINES} WHERE ${SPENT} AND i.expense_date BETWEEN $1 AND $2${scope(p)}`, p))[0];
    return { total: r.total as number, claims: r.claims as number, lines: r.lines as number };
  };

  /* ---- headline ---- */
  const [cur, before] = await Promise.all([sumBetween(f.from, f.to), sumBetween(prev.from, prev.to)]);
  const pP: unknown[] = [];
  const pending = (await q<Row>(`SELECT COALESCE(sum(i.amount),0)::numeric AS total, count(DISTINCT c.id)::int AS n ${LINES} WHERE c.kind = 'claim' AND c.status = 'submitted'${scope(pP)}`, pP))[0];
  // Decisions made in the period: approval and payment speed, rejection rate. (Not filtered by line: a claim is decided as a whole.)
  const pD: unknown[] = [f.from, f.to];
  const who = (p: unknown[]) => `${company ? '' : ` AND c.user_id = $${p.push(user.id)}`}${f.department ? ` AND u.department = $${p.push(f.department)}` : ''}${f.projectId ? ` AND EXISTS (SELECT 1 FROM claim_items i WHERE i.claim_id = c.id AND i.project_id = $${p.push(f.projectId)})` : ''}`;
  const dec = (await q<Row>(`SELECT
      count(*) FILTER (WHERE c.status IN ('approved','paid','settled'))::int AS approved,
      count(*) FILTER (WHERE c.status = 'rejected')::int AS rejected,
      avg(EXTRACT(EPOCH FROM (c.decided_at - c.submitted_at)) / 3600) FILTER (WHERE c.status IN ('approved','paid','settled') AND c.submitted_at IS NOT NULL AND c.source = 'claim') AS approve_h,
      avg(EXTRACT(EPOCH FROM (c.paid_at - c.decided_at)) / 86400) FILTER (WHERE c.paid_at IS NOT NULL AND c.decided_at IS NOT NULL AND c.source = 'claim') AS pay_d
    FROM claims c JOIN users u ON u.id = c.user_id WHERE c.decided_at::date BETWEEN $1 AND $2${who(pD)}`, pD))[0];

  /* ---- trend: each month in the period vs the same month a year before ---- */
  const months = monthsIn(f.from, f.to);
  const pT: unknown[] = [lastYear(f.from), f.to];
  const tr = await q<Row>(`SELECT to_char(i.expense_date, 'YYYY-MM') AS m, sum(i.amount)::numeric AS total
    ${LINES} WHERE ${SPENT} AND i.expense_date BETWEEN $1 AND $2${scope(pT)} GROUP BY 1`, pT);
  const byM = new Map(tr.map((r) => [r.m as string, r.total as number]));
  const trend = months.map((m) => ({ month: m, total: byM.get(m) ?? 0, lastYear: byM.get(lastYear(`${m}-01`).slice(0, 7)) ?? 0 }));

  /* ---- category groups, departments, people: this period vs the previous one ---- */
  const compare = async (key: string, extraCols = '') => {
    const p: unknown[] = [f.from, f.to, prev.from, prev.to];
    const sc = scope(p);
    return q<Row>(`SELECT ${key} AS name${extraCols},
        COALESCE(sum(i.amount) FILTER (WHERE i.expense_date BETWEEN $1 AND $2), 0)::numeric AS total,
        COALESCE(sum(i.amount) FILTER (WHERE i.expense_date BETWEEN $3 AND $4), 0)::numeric AS prev,
        count(DISTINCT c.id) FILTER (WHERE i.expense_date BETWEEN $1 AND $2)::int AS claims
      ${LINES} WHERE ${SPENT} AND i.expense_date BETWEEN LEAST($1::date, $3::date) AND GREATEST($2::date, $4::date)${sc}
      GROUP BY 1 HAVING COALESCE(sum(i.amount) FILTER (WHERE i.expense_date BETWEEN $1 AND $2), 0) > 0
                     OR COALESCE(sum(i.amount) FILTER (WHERE i.expense_date BETWEEN $3 AND $4), 0) > 0
      ORDER BY 2`, p);
  };
  // Largest first (this period), then what only had spending in the previous period.
  const cmp = (rows: Row[]) => rows.map((r) => ({ name: r.name || '—', total: r.total as number, prev: r.prev as number, change: pct(r.total, r.prev), claims: r.claims as number }))
    .sort((a, b) => b.total - a.total || b.prev - a.prev);
  const [groupsR, deptR, peopleR] = await Promise.all([
    compare(GROUP),
    company ? compare(`NULLIF(u.department, '')`) : Promise.resolve([]),
    company ? compare('u.name') : Promise.resolve([]),
  ]);
  const heads = company ? await q<Row>(`SELECT COALESCE(NULLIF(department, ''), '—') AS d, count(*)::int AS n FROM users WHERE active GROUP BY 1`) : [];
  const departments = cmp(deptR).map((d) => {
    const n = heads.find((h) => h.d === d.name)?.n ?? 0;
    return { ...d, people: n, perPerson: n ? d.total / n : null };
  });

  /* ---- claim sizes and weekdays ---- */
  const pS: unknown[] = [f.from, f.to];
  const sizesR = await q<Row>(`SELECT c.id, sum(i.amount)::numeric AS t ${LINES} WHERE ${SPENT} AND i.expense_date BETWEEN $1 AND $2${scope(pS)} GROUP BY c.id`, pS);
  const BUCKETS: [string, number][] = [['Under 50K', 50e3], ['50K – 200K', 200e3], ['200K – 500K', 500e3], ['500K – 1M', 1e6], ['1M – 5M', 5e6], ['5M and over', Infinity]];
  const sizes = BUCKETS.map(([label], k) => {
    const lo = k ? BUCKETS[k - 1][1] : 0, hi = BUCKETS[k][1];
    const inB = sizesR.filter((r) => r.t >= lo && r.t < hi);
    return { label, count: inB.length, total: inB.reduce((a, r) => a + r.t, 0) };
  });
  const pW: unknown[] = [f.from, f.to];
  const wk = await q<Row>(`SELECT EXTRACT(ISODOW FROM i.expense_date)::int AS d, sum(i.amount)::numeric AS total, count(*)::int AS n
    ${LINES} WHERE ${SPENT} AND i.expense_date BETWEEN $1 AND $2${scope(pW)} GROUP BY 1`, pW);
  const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, k) => ({ label, total: wk.find((r) => r.d === k + 1)?.total ?? 0, count: wk.find((r) => r.d === k + 1)?.n ?? 0 }));

  /* ---- approvals: who takes how long, and what is waiting how long ---- */
  const approvers = company ? (await q<Row>(`
    WITH a AS (
      SELECT ca.user_name, ca.at, c.kind,
             COALESCE(lag(ca.at) OVER (PARTITION BY ca.claim_id ORDER BY ca.stage, ca.at), c.submitted_at) AS since
        FROM claim_approvals ca JOIN claims c ON c.id = ca.claim_id)
    SELECT user_name AS name, count(*)::int AS n, avg(EXTRACT(EPOCH FROM (at - since)) / 3600) AS avg_h,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (at - since)) / 3600) AS median_h,
           max(EXTRACT(EPOCH FROM (at - since)) / 3600) AS max_h
      FROM a WHERE at::date BETWEEN $1 AND $2 AND since IS NOT NULL GROUP BY 1 ORDER BY 3 DESC NULLS LAST`, [f.from, f.to]))
    .map((r) => ({ name: r.name, approvals: r.n, avgHours: Number(r.avg_h ?? 0), medianHours: Number(r.median_h ?? 0), maxHours: Number(r.max_h ?? 0) })) : [];
  const pA: unknown[] = [];
  const waiting = await q<Row>(`SELECT c.id, c.claim_no, c.title, c.kind, c.total, c.submitted_at, u.name AS employee, c.stages, c.stage,
      EXTRACT(EPOCH FROM (now() - c.submitted_at)) / 86400 AS days
    FROM claims c JOIN users u ON u.id = c.user_id WHERE c.status = 'submitted'${who(pA)} ORDER BY c.submitted_at`, pA);
  const AGE: [string, number][] = [['0–2 days', 3], ['3–7 days', 8], ['8–14 days', 15], ['15+ days', Infinity]];
  const aging = AGE.map(([label], k) => {
    const lo = k ? AGE[k - 1][1] : 0, hi = AGE[k][1];
    const inB = waiting.filter((r) => r.days >= lo && r.days < hi);
    return { label, count: inB.length, total: inB.reduce((a, r) => a + r.total, 0) };
  });
  const oldest = waiting.slice(0, 6).map((r) => ({ id: r.id, claimNo: r.claim_no, title: r.title, kind: r.kind, employee: r.employee, total: r.total,
    days: Math.floor(r.days), waitingFor: (r.stages?.[r.stage]?.label as string) || 'Approval team' }));

  /* ---- budgets: this year so far and where the run rate ends the year ---- */
  const year = Number(f.to.slice(0, 4));
  const yStart = `${year}-01-01`, today = iso(new Date());
  const yEnd = today.slice(0, 4) === String(year) ? today : `${year}-12-31`;
  const elapsed = (new Date(`${yEnd}T00:00:00Z`).getTime() - new Date(`${yStart}T00:00:00Z`).getTime()) / DAY + 1;
  const yearDays = (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / DAY;
  const budgets = company ? (await q<Row>(`SELECT cat.name, cat.yearly_budget AS budget,
      COALESCE((SELECT sum(i.amount) FROM claim_items i JOIN claims c ON c.id = i.claim_id WHERE i.category_id = cat.id AND ${SPENT} AND i.expense_date BETWEEN $1 AND $2), 0)::numeric AS spent
    FROM categories cat WHERE cat.yearly_budget > 0 ORDER BY cat.name`, [yStart, yEnd]))
    .map((r) => { const forecast = (r.spent / elapsed) * yearDays; return { name: r.name, budget: r.budget, spent: r.spent, used: r.spent / r.budget, forecast, forecastUse: forecast / r.budget }; })
    .sort((a, b) => b.forecastUse - a.forecastUse) : [];

  /* ---- projects: budget, spend, monthly burn (last 90 days) and months of budget left ---- */
  const projects = company ? (await q<Row>(`SELECT p.id, p.code, p.name, p.budget, p.status,
      COALESCE((SELECT sum(i.amount) FROM claim_items i JOIN claims c ON c.id = i.claim_id WHERE i.project_id = p.id AND ${SPENT}), 0)::numeric AS spent,
      COALESCE((SELECT sum(i.amount) FROM claim_items i JOIN claims c ON c.id = i.claim_id WHERE i.project_id = p.id AND ${SPENT} AND i.expense_date > current_date - 90), 0)::numeric AS last90
    FROM projects p WHERE p.status <> 'closed' ORDER BY p.name`))
    .map((r) => { const burn = r.last90 / 3; const left = r.budget != null ? r.budget - r.spent : null; return { id: r.id, code: r.code, name: r.name, status: r.status, budget: r.budget, spent: r.spent, used: r.budget ? r.spent / r.budget : null, burn, monthsLeft: left !== null && burn > 0 ? left / burn : null }; }) : [];

  /* ---- things to look at ---- */
  const pX: unknown[] = [f.from, f.to];
  const sx = scope(pX);
  const dupes = await q<Row>(`SELECT a.id AS a_line, c.id AS claim_id, c.claim_no, u.name AS employee, a.description, a.amount, a.expense_date, c2.id AS other_id, c2.claim_no AS other_no, b.expense_date AS other_date
    ${LINES.replace('claim_items i', 'claim_items a').replace('i.claim_id', 'a.claim_id').replace('i.category_id', 'a.category_id')}
      JOIN claim_items b ON b.amount = a.amount AND b.id <> a.id AND abs(b.expense_date - a.expense_date) <= 3
      JOIN claims c2 ON c2.id = b.claim_id AND c2.user_id = c.user_id AND c2.status NOT IN ('draft','cancelled','rejected') AND c2.kind = 'claim'
    WHERE c.kind = 'claim' AND c.status IN ('submitted','approved','paid') AND a.expense_date BETWEEN $1 AND $2 AND a.amount >= 10000 AND (c.id < c2.id OR (c.id = c2.id AND a.id < b.id))
      ${sx.replace(/\bi\./g, 'a.')}
    ORDER BY a.amount DESC LIMIT 15`, pX);
  const pL: unknown[] = [f.from, f.to];
  const large = await q<Row>(`WITH med AS (
      SELECT i.category_id, percentile_cont(0.5) WITHIN GROUP (ORDER BY i.amount) AS m, count(*) AS n
        FROM claim_items i JOIN claims c ON c.id = i.claim_id WHERE ${SPENT} AND i.expense_date > current_date - 365 GROUP BY 1)
    SELECT i.id, c.id AS claim_id, c.claim_no, u.name AS employee, i.description, i.amount, cat.name AS category, med.m AS median
      ${LINES} JOIN med ON med.category_id = i.category_id
    WHERE c.kind = 'claim' AND c.status IN ('submitted','approved','paid') AND i.expense_date BETWEEN $1 AND $2 AND med.n >= 5 AND i.amount > 3 * med.m${scope(pL)}
    ORDER BY i.amount / med.m DESC LIMIT 15`, pL);
  const pR: unknown[] = [f.from, f.to];
  const noReceipt = await q<Row>(`SELECT c.id AS claim_id, c.claim_no, u.name AS employee, c.title, c.total
    FROM claims c JOIN users u ON u.id = c.user_id
    WHERE c.kind = 'claim' AND c.source = 'claim' AND c.status IN ('submitted','approved','paid') AND c.total >= 100000
      AND NOT EXISTS (SELECT 1 FROM attachments t WHERE t.claim_id = c.id) AND COALESCE(c.submitted_at, c.created_at)::date BETWEEN $1 AND $2${who(pR)}
    ORDER BY c.total DESC LIMIT 15`, pR);
  const pO: unknown[] = [f.from, f.to];
  const ownApproved = company ? await q<Row>(`SELECT DISTINCT c.id AS claim_id, c.claim_no, u.name AS employee, c.title, c.total
    FROM claim_events e JOIN claims c ON c.id = e.claim_id JOIN users u ON u.id = c.user_id
    WHERE e.action LIKE '%own request%' AND e.at::date BETWEEN $1 AND $2 ORDER BY c.claim_no LIMIT 15`, pO) : [];

  /* ---- cash advances ---- */
  const pV: unknown[] = [];
  const adv = await q<Row>(`SELECT c.id, c.claim_no, c.title, c.total, c.status, c.paid_at, c.settled_at, u.name AS employee,
      EXTRACT(EPOCH FROM (now() - c.paid_at)) / 86400 AS out_days, EXTRACT(EPOCH FROM (c.settled_at - c.paid_at)) / 86400 AS settle_days,
      (SELECT s.pay_amount FROM claims s WHERE s.advance_id = c.id AND s.status = 'paid' ORDER BY s.paid_at DESC LIMIT 1) AS diff
    FROM claims c JOIN users u ON u.id = c.user_id WHERE c.kind = 'advance' AND c.status IN ('paid','settled')${who(pV)}`, pV);
  const outstanding = adv.filter((a) => a.status === 'paid');
  const OUT: [string, number][] = [['Under 15 days', 15], ['15–30 days', 31], ['31–60 days', 61], ['Over 60 days', Infinity]];
  const settledIn = adv.filter((a) => a.status === 'settled' && a.settled_at && iso(new Date(a.settled_at)) >= f.from && iso(new Date(a.settled_at)) <= f.to);
  const advances = {
    outstandingTotal: outstanding.reduce((a, r) => a + r.total, 0), outstandingCount: outstanding.length,
    aging: OUT.map(([label], k) => { const lo = k ? OUT[k - 1][1] : 0, hi = OUT[k][1]; const b = outstanding.filter((r) => r.out_days >= lo && r.out_days < hi); return { label, count: b.length, total: b.reduce((a, r) => a + r.total, 0) }; }),
    avgSettleDays: settledIn.length ? settledIn.reduce((a, r) => a + Number(r.settle_days), 0) / settledIn.length : null,
    settledCount: settledIn.length,
    returned: settledIn.reduce((a, r) => a + (r.diff < 0 ? -r.diff : 0), 0),
    extraPaid: settledIn.reduce((a, r) => a + (r.diff > 0 ? r.diff : 0), 0),
    oldest: outstanding.sort((a, b) => b.out_days - a.out_days).slice(0, 5).map((r) => ({ id: r.id, advanceNo: r.claim_no, title: r.title, employee: r.employee, total: r.total, days: Math.floor(r.out_days) })),
  };

  /* ---- petty cash: balance, monthly payouts (last 3 months) and months of cash left ---- */
  const funds = (company || can(user, 'petty.view') || can(user, 'petty.manage')) ? (await q<Row>(`SELECT f.id, f.name, f.float_amount,
      COALESCE((SELECT sum(amount) FROM petty_txns t WHERE t.fund_id = f.id), 0)::numeric AS balance,
      COALESCE((SELECT -sum(amount) FROM petty_txns t WHERE t.fund_id = f.id AND t.amount < 0 AND t.kind IN ('payout','adjust') AND t.txn_date > current_date - 90), 0)::numeric AS out90
    FROM petty_funds f WHERE f.active ORDER BY f.name`))
    .map((r) => { const burn = r.out90 / 3; return { id: r.id, name: r.name, float: r.float_amount, balance: r.balance, burn, monthsLeft: burn > 0 ? r.balance / burn : null }; }) : [];

  return {
    company, currency: s.currency, from: f.from, to: f.to, prev,
    headline: {
      spent: cur.total, prevSpent: before.total, change: pct(cur.total, before.total), claims: cur.claims, lines: cur.lines,
      avgClaim: cur.claims ? cur.total / cur.claims : 0, pending: pending.total, pendingCount: pending.n,
      approvedCount: dec.approved, rejectedCount: dec.rejected, rejectionRate: dec.approved + dec.rejected ? dec.rejected / (dec.approved + dec.rejected) : null,
      avgApprovalHours: dec.approve_h === null ? null : Number(dec.approve_h), avgPayDays: dec.pay_d === null ? null : Number(dec.pay_d),
    },
    trend, groups: cmp(groupsR), departments, people: cmp(peopleR).slice(0, 15), sizes, weekdays,
    approvers, aging, oldest, budgets, projects, advances, funds,
    flags: {
      duplicates: dupes.map((r) => ({ claimId: r.claim_id, claimNo: r.claim_no, otherId: r.other_id, otherNo: r.other_no, employee: r.employee, description: r.description, amount: r.amount, date: iso(new Date(r.expense_date)), otherDate: iso(new Date(r.other_date)) })),
      large: large.map((r) => ({ claimId: r.claim_id, claimNo: r.claim_no, employee: r.employee, description: r.description, amount: r.amount, category: r.category, median: Number(r.median), times: r.amount / Number(r.median) })),
      noReceipt: noReceipt.map((r) => ({ claimId: r.claim_id, claimNo: r.claim_no, employee: r.employee, title: r.title, total: r.total })),
      ownApproved: ownApproved.map((r) => ({ claimId: r.claim_id, claimNo: r.claim_no, employee: r.employee, title: r.title, total: r.total })),
    },
    options: company ? {
      departments: (await q<Row>(`SELECT DISTINCT department AS d FROM users WHERE department <> '' ORDER BY 1`)).map((r) => r.d as string),
      groups: (await q<Row>(`SELECT DISTINCT COALESCE(NULLIF(group_name, ''), name) AS g FROM categories ORDER BY 1`)).map((r) => r.g as string),
      projects: (await q<Row>(`SELECT id, code, name FROM projects ORDER BY status = 'closed', name`)).map((r) => ({ id: r.id as string, name: (r.code ? `${r.code} · ` : '') + r.name })),
    } : { departments: [], groups: (await q<Row>(`SELECT DISTINCT COALESCE(NULLIF(group_name, ''), name) AS g FROM categories ORDER BY 1`)).map((r) => r.g as string), projects: [] },
  };
}
export type Insights = Awaited<ReturnType<typeof insights>>;

/** Excel: one sheet per section. */
export async function insightsXlsx(user: PublicUser, f: InsightFilter) {
  const d = await insights(user, f);
  const s = await getSettings();
  const wb = new ExcelJS.Workbook();
  wb.creator = s.companyName;
  const brand = 'FF' + (s.primaryColor || '#008b47').slice(1).toUpperCase();
  const money = '#,##0;[Red]-#,##0', percent = '0.0%;[Red]-0.0%';
  const sheet = (name: string, cols: [string, number, ('money' | 'pct' | 'num')?][], rows: unknown[][]) => {
    const ws = wb.addWorksheet(name);
    ws.columns = cols.map(([, w]) => ({ width: w }));
    const h = ws.addRow(cols.map(([t]) => t));
    h.eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: brand } }; });
    for (const r of rows) {
      const row = ws.addRow(r);
      cols.forEach(([, , t], k) => { if (t === 'money') row.getCell(k + 1).numFmt = money; if (t === 'pct') row.getCell(k + 1).numFmt = percent; if (t === 'num') row.getCell(k + 1).numFmt = '0.0'; });
    }
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  };
  const H = d.headline;
  sheet('Summary', [['Measure', 34], ['Value', 18]], [
    ['Period', `${d.from} to ${d.to}`], ['Compared with', `${d.prev.from} to ${d.prev.to}`],
    [`Spent (${s.currency})`, H.spent], [`Spent, previous period (${s.currency})`, H.prevSpent], ['Change', H.change ?? ''],
    ['Claims', H.claims], [`Average claim (${s.currency})`, Math.round(H.avgClaim)], [`Waiting for approval (${s.currency})`, H.pending],
    ['Rejection rate', H.rejectionRate ?? ''], ['Average hours to approve', H.avgApprovalHours ?? ''], ['Average days from approval to payment', H.avgPayDays ?? ''],
  ]);
  sheet('Monthly trend', [['Month', 12], [`Spent (${s.currency})`, 18, 'money'], [`Same month last year`, 22, 'money'], ['Change', 10, 'pct']], d.trend.map((t) => [t.month, t.total, t.lastYear, t.lastYear ? (t.total - t.lastYear) / t.lastYear : '']));
  const cmpCols: [string, number, ('money' | 'pct' | 'num')?][] = [['Name', 28], [`This period (${s.currency})`, 18, 'money'], [`Previous (${s.currency})`, 18, 'money'], ['Change', 10, 'pct'], ['Claims', 9]];
  sheet('Category groups', cmpCols, d.groups.map((g) => [g.name, g.total, g.prev, g.change ?? '', g.claims]));
  if (d.company) {
    sheet('Departments', [...cmpCols, ['People', 9], [`Per person (${s.currency})`, 18, 'money']], d.departments.map((g) => [g.name, g.total, g.prev, g.change ?? '', g.claims, g.people, g.perPerson ?? '']));
    sheet('Top spenders', cmpCols, d.people.map((g) => [g.name, g.total, g.prev, g.change ?? '', g.claims]));
    sheet('Approval speed', [['Approver', 26], ['Approvals', 11], ['Average hours', 14, 'num'], ['Median hours', 14, 'num'], ['Longest hours', 14, 'num']], d.approvers.map((a) => [a.name, a.approvals, a.avgHours, a.medianHours, a.maxHours]));
    sheet('Budgets', [['Category', 26], [`Yearly budget (${s.currency})`, 20, 'money'], [`Spent this year (${s.currency})`, 20, 'money'], ['Used', 10, 'pct'], [`Forecast for the year (${s.currency})`, 24, 'money'], ['Forecast use', 13, 'pct']], d.budgets.map((b) => [b.name, b.budget, b.spent, b.used, Math.round(b.forecast), b.forecastUse]));
    sheet('Projects', [['Project', 30], [`Budget (${s.currency})`, 18, 'money'], [`Spent (${s.currency})`, 18, 'money'], ['Used', 10, 'pct'], [`Monthly burn (${s.currency})`, 18, 'money'], ['Months of budget left', 20, 'num']], d.projects.map((p) => [`${p.code ? `${p.code} ` : ''}${p.name}`, p.budget ?? '', p.spent, p.used ?? '', Math.round(p.burn), p.monthsLeft ?? '']));
  }
  sheet('Waiting for approval', [['Age', 14], ['Count', 9], [`Amount (${s.currency})`, 18, 'money']], d.aging.map((a) => [a.label, a.count, a.total]));
  sheet('To check', [['Check', 22], ['Claim', 16], ['Employee', 20], ['Detail', 50], [`Amount (${s.currency})`, 18, 'money']], [
    ...d.flags.duplicates.map((x) => ['Possible duplicate', x.claimNo, x.employee, `${x.description} (${x.date}) also in ${x.otherNo} (${x.otherDate})`, x.amount]),
    ...d.flags.large.map((x) => ['Unusually large', x.claimNo, x.employee, `${x.description}: ${x.times.toFixed(1)}× the usual ${x.category}`, x.amount]),
    ...d.flags.noReceipt.map((x) => ['No receipt attached', x.claimNo, x.employee, x.title, x.total]),
    ...d.flags.ownApproved.map((x) => ['Approved own request', x.claimNo, x.employee, x.title, x.total]),
  ]);
  return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), filename: `Insights ${d.from} to ${d.to}.xlsx` };
}
