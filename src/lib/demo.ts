/* Demo data (Settings → Demo data): a realistic company year so every screen has something to show.
   Everything created here is flagged `demo`, so Reset/Remove deletes exactly this and never real records.
   Written straight into the database with past dates, so no Telegram/email/phone alerts are sent. */
import bcrypt from 'bcryptjs';
import type { PoolClient } from 'pg';
import { one, q, tx } from './db';
import { HttpError } from './http';
import { buildStages, stageColumns, type Stage } from './approvals';
import { nextClaimNo } from './lists';
import { getSettings, todayIn } from './settings';
import { signaturePng } from './png';
import type { PublicUser } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

/* ---------- small helpers ---------- */
/** Same "random" data on every reset (mulberry32). */
function rng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const DAY = 864e5;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const at = (day: string, hour: number, min = 0) => new Date(`${day}T${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}:00+06:30`);

/* ---------- the company ---------- */
const DEPARTMENTS = ['Management', 'Sales', 'Operations', 'Finance', 'IT', 'Marketing', 'HR'];
interface Person { key: string; username: string; name: string; dept: string; role: string; email: string; manager?: string }
const PEOPLE: Person[] = [
  { key: 'khin', username: 'khin', name: 'Daw Khin Myat', dept: 'Management', role: 'director', email: 'khin.myat@demo.sunfix.test' },
  { key: 'thandar', username: 'thandar', name: 'Thandar Win', dept: 'Finance', role: 'finance', email: 'thandar.win@demo.sunfix.test' },
  { key: 'nilar', username: 'nilar', name: 'Nilar Aung', dept: 'Finance', role: 'cashier', email: 'nilar.aung@demo.sunfix.test' },
  { key: 'kyaw', username: 'kyaw', name: 'Kyaw Zin', dept: 'Sales', role: 'approver', email: 'kyaw.zin@demo.sunfix.test', manager: 'khin' },
  { key: 'hla', username: 'hla', name: 'Hla Myint', dept: 'Operations', role: 'approver', email: 'hla.myint@demo.sunfix.test', manager: 'khin' },
  { key: 'su', username: 'su', name: 'Su Mon Htet', dept: 'IT', role: 'approver', email: 'su.mon@demo.sunfix.test', manager: 'khin' },
  { key: 'aye', username: 'aye', name: 'Aye Aye Mon', dept: 'Sales', role: 'employee', email: 'aye.mon@demo.sunfix.test', manager: 'kyaw' },
  { key: 'min', username: 'min', name: 'Min Thu', dept: 'Sales', role: 'employee', email: 'min.thu@demo.sunfix.test', manager: 'kyaw' },
  { key: 'phyo', username: 'phyo', name: 'Phyo Wai', dept: 'Sales', role: 'employee', email: 'phyo.wai@demo.sunfix.test', manager: 'kyaw' },
  { key: 'zaw', username: 'zaw', name: 'Zaw Lin', dept: 'Operations', role: 'employee', email: 'zaw.lin@demo.sunfix.test', manager: 'hla' },
  { key: 'naing', username: 'naing', name: 'Naing Oo', dept: 'Operations', role: 'employee', email: 'naing.oo@demo.sunfix.test', manager: 'hla' },
  { key: 'ei', username: 'ei', name: 'Ei Phyu', dept: 'IT', role: 'employee', email: 'ei.phyu@demo.sunfix.test', manager: 'su' },
  { key: 'may', username: 'may', name: 'May Thet', dept: 'Marketing', role: 'employee', email: 'may.thet@demo.sunfix.test', manager: 'kyaw' },
  { key: 'yin', username: 'yin', name: 'Yin Yin Nwe', dept: 'HR', role: 'employee', email: 'yin.nwe@demo.sunfix.test', manager: 'khin' },
];
export const DEMO_PASSWORD = 'demo123';
const POSITION: Record<string, string> = {
  khin: 'Executive Director', thandar: 'Chief Accountant', nilar: 'Cashier', kyaw: 'Sales Manager', hla: 'Operations Manager', su: 'IT Manager',
  aye: 'Sales Executive', min: 'Sales Executive', phyo: 'Senior Sales Executive', zaw: 'Site Engineer', naing: 'Site Supervisor', ei: 'IT Support Engineer',
  may: 'Marketing Executive', yin: 'HR Officer',
};

/** What each department spends on: [category, description, min, max, merchant]. Amounts in MMK. */
type Tpl = [string, string, number, number, string];
const T: Record<string, Tpl[]> = {
  travel: [
    ['Trip', 'Flight Yangon – Mandalay return', 180000, 320000, 'Golden Wings Airways'],
    ['Trip', 'Express bus Yangon – Mandalay', 28000, 60000, 'Shwe Mandalar Express'],
    ['Trip', 'Flight Yangon – Naypyitaw return', 160000, 280000, 'Golden Wings Airways'],
    ['Trip', 'Hotel, 2 nights', 90000, 260000, 'Hillview Business Hotel'],
    ['Trip', 'Hotel, 1 night', 45000, 130000, 'Riverside Inn'],
  ],
  local: [
    ['Transportation', 'Taxi to client office', 4000, 18000, 'City Taxi Service'],
    ['Transportation', 'Ride-hailing, client visits (several trips)', 15000, 48000, 'RideNow'],
    ['Transportation', 'Parking fees', 2000, 8000, 'Downtown Parking'],
  ],
  meals: [
    ['Entertainment', 'Lunch with client', 25000, 120000, 'Royal Garden Restaurant'],
    ['Entertainment', 'Working dinner, project team', 60000, 180000, 'Teak House Kitchen'],
    ['Entertainment', 'Meals during business trip', 15000, 60000, 'Various'],
    ['Entertainment', 'Dinner for distributor meeting', 150000, 480000, 'Lotus Palace'],
  ],
  ops: [
    ['Transportation', 'Diesel for delivery van', 60000, 190000, 'Shwe Fuel Station'],
    ['Transportation', 'Generator diesel, warehouse', 90000, 260000, 'Shwe Fuel Station'],
    ['Others', 'Van service and brake pads', 120000, 420000, 'Myanmar Auto Care'],
    ['Others', 'Warehouse roof leak repair', 250000, 900000, 'Build Right Contractors'],
    ['Office Supply', 'Packing tape and cartons', 20000, 85000, 'Paper Plus Stationery'],
  ],
  it: [
    ['Tower & Electric Bill', 'Mobile data top-up', 10000, 40000, 'Telecom Shop'],
    ['Tower & Electric Bill', 'Office internet, extra bandwidth', 60000, 150000, 'FiberNet'],
    ['Computer Repair', 'Keyboard and mouse', 35000, 90000, 'Tech Corner'],
    ['Computer Repair', 'Network switch', 180000, 420000, 'Tech Corner'],
    ['Others', 'Online cloud certification course', 150000, 450000, 'LearnPro Academy'],
  ],
  office: [
    ['Office Supply', 'A4 paper and printer toner', 45000, 180000, 'Paper Plus Stationery'],
    ['Office Supply', 'Stationery for the office', 12000, 60000, 'Paper Plus Stationery'],
    ['Others', 'Courier, documents to Mandalay', 8000, 25000, 'Express Courier'],
  ],
  marketing: [
    ['Entertainment', 'Trade fair booth snacks and drinks', 80000, 250000, 'Event Catering Co.'],
    ['Office Supply', 'Brochure printing', 150000, 520000, 'PrintHouse'],
    ['Trip', 'Trade fair travel', 120000, 300000, 'Golden Wings Airways'],
  ],
  hr: [
    ['Others', 'Staff first-aid training', 200000, 500000, 'SafeWork Training Centre'],
    ['Entertainment', 'New staff welcome lunch', 60000, 160000, 'Royal Garden Restaurant'],
    ['Others', 'Recruitment ad, job portal', 50000, 150000, 'JobLink'],
  ],
};
const MIX: Record<string, string[]> = {
  Sales: ['local', 'local', 'meals', 'meals', 'travel'],
  Operations: ['ops', 'ops', 'local', 'office'],
  IT: ['it', 'it', 'office'],
  Marketing: ['marketing', 'meals', 'local'],
  HR: ['hr', 'office', 'meals'],
  Finance: ['office', 'local'],
  Management: ['travel', 'meals', 'local'],
};
const TITLE: Record<string, string[]> = {
  local: ['Client visits', 'Yangon client meetings', 'Transport, customer calls'],
  meals: ['Client meals', 'Business meals', 'Distributor meeting'],
  travel: ['Mandalay sales trip', 'Naypyitaw business trip', 'Upcountry customer visit'],
  ops: ['Fleet and warehouse costs', 'Delivery van running costs', 'Warehouse maintenance'],
  it: ['IT costs', 'Network and devices', 'Connectivity and training'],
  office: ['Office supplies', 'Office running costs'],
  marketing: ['Trade fair', 'Marketing materials', 'Campaign costs'],
  hr: ['Staff training', 'Recruitment and onboarding'],
};
/** Larger recent claims; waitLevel = the level (0-based) the claim is waiting at. */
const BIG: { who: string; daysAgo: number; title: string; merchant: string; status: 'submitted' | 'approved' | 'paid'; waitLevel?: number; items: [string, string, number][] }[] = [
  { who: 'su', daysAgo: 6, title: 'Laptops for support team', merchant: 'Tech Corner', status: 'submitted', waitLevel: 2, items: [['New Computer', '3 laptops for the support team', 7350000]] },
  { who: 'may', daysAgo: 4, title: 'Trade fair stand – November', merchant: 'Event Catering Co.', status: 'submitted', waitLevel: 1, items: [['Entertainment', 'Stand catering, 3 days', 420000], ['Office Supply', 'Banners and brochures', 680000], ['Trip', 'Team travel to venue', 240000]] },
  { who: 'naing', daysAgo: 3, title: 'Generator service', merchant: 'Myanmar Auto Care', status: 'submitted', waitLevel: 1, items: [['Others', 'Generator full service and parts', 1150000]] },
  { who: 'aye', daysAgo: 2, title: 'Mandalay distributor tour', merchant: 'Golden Wings Airways', status: 'submitted', waitLevel: 0, items: [['Trip', 'Flight Yangon – Mandalay return', 265000], ['Trip', 'Hotel, 3 nights', 315000], ['Entertainment', 'Distributor dinner', 185000]] },
  { who: 'zaw', daysAgo: 40, title: 'Forklift repair', merchant: 'Heavy Equipment Services', status: 'paid', items: [['Others', 'Forklift engine overhaul', 2650000]] },
  { who: 'hla', daysAgo: 12, title: 'Warehouse racking', merchant: 'Build Right Contractors', status: 'approved', items: [['Others', 'Extra racking, Mandalay warehouse', 1480000]] },
];
const REJECT = ['Please attach the hotel invoice, not the booking screenshot.', 'Receipt is not readable — please upload a clearer photo.',
  'Client name missing in the description.', 'This is over the meal limit; please split personal items.', 'Duplicate of an earlier claim.'];
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* ---------- receipt PDF (tiny, valid PDF written by hand) ---------- */
function receiptPdf(merchant: string, no: string, day: string, lines: [string, number][], currency: string) {
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`).replace(/[^\x20-\x7e]/g, '-');
  const total = lines.reduce((s, l) => s + l[1], 0);
  const fmt = (n: number) => n.toLocaleString('en-US');
  const ops: string[] = ['BT', '/F2 13 Tf', '18 310 Td', `(${esc(merchant)}) Tj`, '/F1 8 Tf', '0 -14 Td', `(Receipt ${esc(no)}   ${esc(day)}) Tj`, '0 -10 Td', '(--------------------------------------------------) Tj'];
  for (const [d, a] of lines) ops.push('0 -14 Td', `(${esc(d.slice(0, 34))}) Tj`, '140 0 Td', `(${esc(fmt(a))}) Tj`, '-140 0 Td');
  ops.push('0 -12 Td', '(--------------------------------------------------) Tj', '/F2 10 Tf', '0 -16 Td', `(TOTAL ${esc(currency)}) Tj`, '140 0 Td', `(${esc(fmt(total))}) Tj`,
    '-140 -22 Td', '/F1 7 Tf', '(Thank you. Demo receipt - not a real document.) Tj', 'ET');
  const stream = ops.join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 226 340] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

/* ---------- status / counts ---------- */
export async function demoStatus() {
  const r = await one<Row>(`SELECT (SELECT count(*) FROM users WHERE demo)::int AS people,
      (SELECT count(*) FROM claims c JOIN users u ON u.id = c.user_id WHERE u.demo AND c.kind = 'claim')::int AS claims,
      (SELECT count(*) FROM claims c JOIN users u ON u.id = c.user_id WHERE u.demo AND c.kind = 'advance')::int AS advances,
      (SELECT count(*) FROM petty_funds WHERE demo)::int AS funds,
      (SELECT count(*) FROM claims c JOIN users u ON u.id = c.user_id WHERE NOT u.demo)::int AS real_claims,
      (SELECT count(*) FROM users WHERE NOT demo AND active)::int AS real_people`);
  return { loaded: r!.people > 0, people: r!.people, claims: r!.claims, advances: r!.advances, funds: r!.funds, realClaims: r!.real_claims, realPeople: r!.real_people, password: DEMO_PASSWORD };
}

/** Deletes everything flagged demo (and the claims of demo people). Real records are kept. */
async function removeDemo(db: PoolClient) {
  await q(`DELETE FROM assets WHERE key IN (SELECT 'sig:' || id FROM users WHERE demo)`, [], db);
  await q(`UPDATE claims SET advance_id = NULL WHERE advance_id IN (SELECT c.id FROM claims c JOIN users u ON u.id = c.user_id WHERE u.demo)`, [], db);
  await q(`DELETE FROM claims WHERE user_id IN (SELECT id FROM users WHERE demo)`, [], db);
  await q(`DELETE FROM petty_funds WHERE demo`, [], db);
  await q(`DELETE FROM projects WHERE demo AND NOT EXISTS (SELECT 1 FROM claim_items i WHERE i.project_id = projects.id)`, [], db);
  await q(`DELETE FROM approval_rules WHERE demo`, [], db);
  await q(`DELETE FROM users WHERE demo`, [], db);
  await q(`DELETE FROM roles WHERE demo AND NOT EXISTS (SELECT 1 FROM users u WHERE u.role = roles.key)`, [], db);
  await q(`DELETE FROM payment_methods WHERE demo AND NOT EXISTS (SELECT 1 FROM claims c WHERE c.pay_method = payment_methods.key)`, [], db);
  await q(`DELETE FROM departments WHERE demo AND NOT EXISTS (SELECT 1 FROM users u WHERE u.department = departments.name)`, [], db);
  await q(`UPDATE categories SET yearly_budget = NULL, demo_budget = false WHERE demo_budget`, [], db);
}

/* ---------- load ---------- */
async function loadDemo(db: PoolClient) {
  const s = await getSettings(db);
  const R = rng(20261022);
  const pick = <X,>(a: X[]) => a[Math.floor(R() * a.length)];
  const between = (lo: number, hi: number, step = 500) => Math.round((lo + R() * (hi - lo)) / step) * step;
  const today = todayIn(s.timezone);
  const todayD = new Date(`${today}T00:00:00Z`);

  // Roles, departments, payment methods, budgets
  await q(`INSERT INTO roles (key, name, description, permissions, demo) VALUES
             ('director', 'Director', 'Approves large claims and sees all company spending', ARRAY['claim.create','advance.request','claim.approve','claim.view_all','report.view_all'], true),
             ('cashier', 'Cashier', 'Pays approved claims and keeps the petty cash', ARRAY['claim.create','advance.request','claim.pay','petty.view'], true)
           ON CONFLICT (key) DO NOTHING`, [], db);
  for (const d of DEPARTMENTS) await q(`INSERT INTO departments (name, demo) VALUES ($1, true) ON CONFLICT (name) DO NOTHING`, [d], db);
  await q(`INSERT INTO payment_methods (key, name, kind, ref_label, sort, demo) VALUES
             ('kbzpay', 'KBZPay', 'other', 'Transaction ID', 10, true), ('wavemoney', 'Wave Money', 'other', 'Transaction ID', 11, true)
           ON CONFLICT (key) DO NOTHING`, [], db);
  const BUDGET: Record<string, number> = { Trip: 12000000, Entertainment: 8000000, Transportation: 8500000, 'Office Supply': 3500000, 'Computer Repair': 2500000, 'Tower & Electric Bill': 6000000, Others: 7000000 };
  for (const [n, b] of Object.entries(BUDGET)) await q(`UPDATE categories SET yearly_budget = $2, demo_budget = true WHERE name = $1 AND yearly_budget IS NULL`, [n, b], db);
  const cats = Object.fromEntries((await q<Row>('SELECT id, name FROM categories', [], db)).map((r) => [r.name, r.id as string]));

  // People (a username already used by a real person gets ".demo")
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const ids: Record<string, string> = {};
  for (const p of PEOPLE) {
    let username = p.username;
    if (await one('SELECT 1 FROM users WHERE username = $1', [username], db)) username = `${p.username}.demo`;
    const r = await one<Row>(`INSERT INTO users (username, name, email, department, role, password_hash, default_pw, demo, notify_email, notify_telegram, created_at)
                              VALUES ($1,$2,$3,$4,$5,$6,false,true,false,false, now() - interval '400 days') RETURNING id`,
      [username, p.name, p.email, p.dept, p.role, hash], db);
    ids[p.key] = r!.id;
  }
  for (const p of PEOPLE) if (p.manager) await q('UPDATE users SET approver_id = $2 WHERE id = $1', [ids[p.key], ids[p.manager]], db);
  for (const p of PEOPLE) await q('UPDATE users SET position = $2 WHERE id = $1', [ids[p.key], POSITION[p.key] ?? ''], db);
  // Everyone gets a (made-up) signature, so the PDF claim forms show signed boxes.
  for (const [i, p] of PEOPLE.entries()) {
    await q(`INSERT INTO assets (key, mime, data) VALUES ($1, 'image/png', $2) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`, [`sig:${ids[p.key]}`, signaturePng(9000 + i * 97)], db);
  }

  // Approval workflow: Finance check from 500,000; Director from 2,000,000 (only if no rules exist yet)
  const rules = await one<{ n: number }>(`SELECT count(*)::int AS n FROM approval_rules WHERE applies_to IN ('claim','all')`, [], db);
  if (!rules!.n) {
    await q(`INSERT INTO approval_rules (min_amount, approver_type, label, applies_to, demo) VALUES (500000, 'team', 'Finance check', 'claim', true)`, [], db);
    await q(`INSERT INTO approval_rules (min_amount, approver_type, user_id, label, applies_to, demo) VALUES (2000000, 'user', $1, 'Director approval', 'claim', true)`, [ids.khin], db);
  }

  // Petty cash funds
  const funds = {
    hq: (await one<Row>(`INSERT INTO petty_funds (name, custodian_id, float_amount, low_threshold, demo, created_at) VALUES ('Yangon HQ Petty Cash', $1, 2500000, 500000, true, now() - interval '400 days') RETURNING id`, [ids.nilar], db))!.id as string,
    mdy: (await one<Row>(`INSERT INTO petty_funds (name, custodian_id, float_amount, low_threshold, demo, created_at) VALUES ('Mandalay Branch Cash', $1, 900000, 250000, true, now() - interval '400 days') RETURNING id`, [ids.hla], db))!.id as string,
  };
  const bal = { hq: 0, mdy: 0 };
  let cheque = 4100;
  const txn = async (fund: 'hq' | 'mdy', kind: string, amount: number, day: string, note: string, by: string, claimId: string | null = null) => {
    bal[fund] += amount;
    await q(`INSERT INTO petty_txns (fund_id, kind, amount, claim_id, txn_date, note, created_by, created_by_name, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [funds[fund], kind, amount, claimId, day, note, ids[by], PEOPLE.find((p) => p.key === by)!.name, at(day, 9)], db);
  };
  const start = new Date(Date.UTC(todayD.getUTCFullYear(), todayD.getUTCMonth() - 12, 1));
  await txn('hq', 'topup', 2500000, iso(start), 'Opening balance', 'thandar');
  await txn('mdy', 'topup', 900000, iso(start), 'Opening balance', 'thandar');

  // Claims: every month for 13 months, each person 1–2 claims; newer months have more claims still in progress.
  const plan: { who: Person; day: string; group: string; age: number }[] = [];
  for (let m = 0; m <= 12; m++) {
    const monthStart = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + m, 1));
    const daysInMonth = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0)).getUTCDate();
    for (const p of PEOPLE) {
      const n = p.role === 'employee' ? (R() < 0.7 ? 1 : 2) : R() < 0.45 ? 1 : 0;
      for (let k = 0; k < n; k++) {
        const dom = 1 + Math.floor(R() * daysInMonth);
        const d = new Date(monthStart.getTime() + (dom - 1) * DAY);
        if (d > todayD) continue;
        plan.push({ who: p, day: iso(d), group: pick(MIX[p.dept]), age: Math.round((todayD.getTime() - d.getTime()) / DAY) });
      }
    }
  }
  // The last three weeks are busy: everyone has one more claim, so Approvals and "to pay" have plenty in them.
  for (const p of PEOPLE) {
    const back = Math.floor(R() * 20);
    plan.push({ who: p, day: iso(new Date(todayD.getTime() - back * DAY)), group: pick(MIX[p.dept]), age: back });
  }
  plan.sort((a, b) => a.day.localeCompare(b.day));
  // Larger recent claims, waiting at each level of the workflow (Finance check from 500,000, Director from 2,000,000).
  for (const b of BIG) plan.push({ who: PEOPLE.find((p) => p.key === b.who)!, day: iso(new Date(todayD.getTime() - b.daysAgo * DAY)), group: `big:${b.title}`, age: b.daysAgo });

  // Who acts at a level: the named person, the Cashier for the cashier role, otherwise Finance (the approval team).
  const approverFor = (st: Stage) => st.kind === 'user' ? st.userId! : st.kind === 'role' ? ids.nilar : ids.thandar;
  const nameOf = (id: string) => PEOPLE.find((p) => ids[p.key] === id)?.name ?? 'Approver';
  let made = 0;

  for (const c of plan) {
    // Items
    const items: { cat: string; desc: string; amount: number; day: string; merchant: string }[] = [];
    let title: string;
    const big = c.group.startsWith('big:') ? BIG.find((b) => `big:${b.title}` === c.group)! : null;
    if (big) { for (const [cat, desc, amount] of big.items) items.push({ cat, desc, amount, day: c.day, merchant: big.merchant }); title = big.title; }
    else {
      const n = 1 + Math.floor(R() * (c.group === 'travel' ? 4 : 3));
      for (let i = 0; i < n; i++) {
        const t = pick(T[c.group]);
        const dd = new Date(new Date(`${c.day}T00:00:00Z`).getTime() + Math.floor(R() * 3) * DAY);
        items.push({ cat: t[0], desc: t[1], amount: between(t[2], t[3]), day: iso(dd > todayD ? todayD : dd), merchant: t[4] });
      }
      title = pick(TITLE[c.group]);
      if (c.group === 'travel' || c.group === 'local' || c.group === 'meals') {
        const mo = MONTH[Number(c.day.slice(5, 7)) - 1];
        title = `${title} – ${mo}`;
      }
    }
    const total = items.reduce((t, i) => t + i.amount, 0);

    // Status by age: older claims are finished; recent ones are at every step.
    const r = R();
    let status: 'draft' | 'submitted' | 'approved' | 'rejected' | 'paid' | 'cancelled';
    if (big) status = big.status;
    else if (c.age > 60) status = r < 0.9 ? 'paid' : r < 0.96 ? 'rejected' : 'cancelled';
    else if (c.age > 25) status = r < 0.55 ? 'paid' : r < 0.75 ? 'approved' : r < 0.9 ? 'submitted' : 'rejected';
    else status = r < 0.12 ? 'paid' : r < 0.3 ? 'approved' : r < 0.78 ? 'submitted' : r < 0.88 ? 'rejected' : 'draft';

    const created = at(c.day, 10 + Math.floor(R() * 6), Math.floor(R() * 60));
    const claimNo = await nextClaimNo(db, created);
    const approverId = c.who.manager ? ids[c.who.manager] : null;
    const cl = await one<Row>(`INSERT INTO claims (claim_no, user_id, title, notes, approver_id, total, created_at, updated_at) VALUES ($1,$2,$3,'',$4,$5,$6,$6) RETURNING id`,
      [claimNo, ids[c.who.key], title, approverId, total, created], db);
    const id = cl!.id as string;
    for (const [i, it] of items.entries()) {
      await q('INSERT INTO claim_items (claim_id, expense_date, category_id, description, amount, sort, invoice_no) VALUES ($1,$2,$3,$4,$5,$6,$7)', [id, it.day, cats[it.cat] ?? null, it.desc, it.amount, i, R() < 0.75 ? `INV-${100000 + Math.floor(R() * 900000)}` : ''], db);
    }
    const merchant = items[0].merchant;
    await q(`INSERT INTO attachments (claim_id, filename, mime, size, data, uploaded_by, created_at) VALUES ($1,$2,'application/pdf',$3,$4,$5,$6)`,
      [id, `receipt-${merchant.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`, 0, receiptPdf(merchant, `R-${claimNo.replace(/\W/g, '').slice(-6)}`, c.day, items.map((i) => [i.desc, i.amount]), s.currency), ids[c.who.key], created], db);
    await q(`UPDATE attachments SET size = length(data) WHERE claim_id = $1`, [id], db);
    const ev = async (who: string | null, action: string, note: string, when: Date) =>
      q('INSERT INTO claim_events (claim_id, user_id, user_name, action, note, at) VALUES ($1,$2,$3,$4,$5,$6)', [id, who, who ? nameOf(who) : 'System', action, note, when], db);
    await ev(ids[c.who.key], 'Created', '', created);
    made++;
    if (status === 'draft') continue;

    // Submitted: the route is fixed now (current workflow rules).
    const submitted = new Date(created.getTime() + (1 + R() * 20) * 3600e3);
    const stages = await buildStages(db, ids[c.who.key], approverId, total);
    await ev(ids[c.who.key], 'Submitted', stages.length > 1 ? `Approval route: ${stages.map((x) => x.label).join(' → ')}` : '', submitted);
    let t = submitted.getTime();
    // How far it got: rejected stops at a random level; submitted waits at one; others pass every level.
    const stopAt = big?.waitLevel !== undefined ? Math.min(big.waitLevel, stages.length - 1) : status === 'submitted' ? Math.floor(R() * stages.length) : status === 'rejected' ? Math.floor(R() * stages.length) : status === 'cancelled' ? 0 : stages.length;
    let decidedBy: string | null = null;
    for (let i = 0; i < stopAt; i++) {
      t += (4 + R() * 40) * 3600e3;
      const by = approverFor(stages[i]);
      await q('INSERT INTO claim_approvals (claim_id, stage, label, user_id, user_name, note, at) VALUES ($1,$2,$3,$4,$5,$6,$7)', [id, i, stages[i].label, by, nameOf(by), '', new Date(t)], db);
      await ev(by, i === stages.length - 1 ? (stages.length > 1 ? `Approved (final, level ${stages.length})` : 'Approved') : `Approved (level ${i + 1} of ${stages.length}) — sent to ${stages[i + 1].label}`, '', new Date(t));
      decidedBy = by;
    }
    const col = stageColumns(stages[Math.min(stopAt, stages.length - 1)]);
    if (status === 'submitted' || status === 'cancelled') {
      await q(`UPDATE claims SET status = $2, submitted_at = $3, stages = $4, stage = $5, approver_id = $6, approver_role = $7, updated_at = $8 WHERE id = $1`,
        [id, status, submitted, JSON.stringify(stages), stopAt, col.approverId, col.approverRole, new Date(t)], db);
      if (status === 'cancelled') await ev(ids[c.who.key], 'Cancelled', '', new Date(t + 3600e3));
      continue;
    }
    if (status === 'rejected') {
      t += (3 + R() * 30) * 3600e3;
      const by = approverFor(stages[stopAt]), note = pick(REJECT);
      await q(`UPDATE claims SET status = 'rejected', submitted_at = $2, stages = $3, stage = $4, approver_id = $5, approver_role = $6, decided_at = $7, decided_by = $8, decision_note = $9, updated_at = $7 WHERE id = $1`,
        [id, submitted, JSON.stringify(stages), stopAt, col.approverId, col.approverRole, new Date(t), by, note], db);
      await ev(by, 'Rejected', note, new Date(t));
      continue;
    }
    // Approved (all levels passed), maybe paid
    await q(`UPDATE claims SET status = 'approved', submitted_at = $2, stages = $3, stage = $4, approver_id = NULL, approver_role = NULL, decided_at = $5, decided_by = $6, updated_at = $5 WHERE id = $1`,
      [id, submitted, JSON.stringify(stages), stages.length - 1, new Date(t), decidedBy], db);
    if (status !== 'paid') continue;
    t += (12 + R() * 96) * 3600e3;
    const paidDay = iso(new Date(Math.min(t, todayD.getTime())));
    const petty = total <= 400000 && R() < 0.85;
    const fund: 'hq' | 'mdy' = c.who.dept === 'Operations' && R() < 0.5 ? 'mdy' : 'hq';
    if (petty) {
      if (bal[fund] < total + (fund === 'hq' ? 300000 : 150000)) await txn(fund, 'topup', (fund === 'hq' ? 2500000 : 900000) - bal[fund], paidDay, `Replenishment, cheque CHQ-${cheque++}`, 'thandar');
      await txn(fund, 'payout', -total, paidDay, `${claimNo} · ${c.who.name} · ${title}`, fund === 'hq' ? 'nilar' : 'hla', id);
      await q(`UPDATE claims SET status = 'paid', paid_at = $2, paid_by = $3, pay_method = 'petty_cash', pay_ref = $4, fund_id = $5, updated_at = $2 WHERE id = $1`,
        [id, at(paidDay, 15), ids[fund === 'hq' ? 'nilar' : 'hla'], `PV-${1000 + made}`, funds[fund]], db);
      await ev(ids[fund === 'hq' ? 'nilar' : 'hla'], 'Paid by Petty cash', `PV-${1000 + made}`, at(paidDay, 15));
    } else {
      const m = R() < 0.65 ? ['bank', 'Bank transfer', `TRX-${800000 + made * 7}`] : R() < 0.6 ? ['kbzpay', 'KBZPay', `KBZ${9100000 + made * 13}`] : ['wavemoney', 'Wave Money', `WM${5200000 + made * 11}`];
      await q(`UPDATE claims SET status = 'paid', paid_at = $2, paid_by = $3, pay_method = $4, pay_ref = $5, updated_at = $2 WHERE id = $1`, [id, at(paidDay, 16), ids.thandar, m[0], m[2]], db);
      await ev(ids.thandar, `Paid by ${m[1]}`, m[2], at(paidDay, 16));
    }
  }

  /* ---- Cash advances: every state, each with its settlement claim where there is one ---- */
  type AdvState = 'submitted' | 'approved' | 'outstanding' | 'settled' | 'settling';
  const ADV: { who: string; daysAgo: number; title: string; amount: number; state: AdvState; spend?: [string, string, number][]; lines?: [string, number, number][] }[] = [
    { who: 'aye', daysAgo: 150, title: 'Advance – Naypyitaw trade fair', amount: 900000, state: 'settled', spend: [['Trip', 'Flight Yangon – Naypyitaw return', 230000], ['Trip', 'Hotel, 3 nights', 360000], ['Entertainment', 'Buyer dinner', 285000]] },
    { who: 'zaw', daysAgo: 110, title: 'Advance – warehouse repairs materials', amount: 600000, state: 'settled', spend: [['Others', 'Roofing sheets and screws', 452000], ['Others', 'Labour, 3 days', 180000]] },
    { who: 'min', daysAgo: 80, title: 'Advance – Mandalay customer visits', amount: 500000, state: 'settled', spend: [['Trip', 'Express bus return', 56000], ['Trip', 'Hotel, 2 nights', 190000], ['Entertainment', 'Meals and client lunch', 148000], ['Transportation', 'Taxis in Mandalay', 61000]] },
    { who: 'may', daysAgo: 60, title: 'Advance – product launch event', amount: 1500000, lines: [['Event catering', 1, 850000], ['Banners and printing', 1, 500000], ['Equipment transport', 1, 150000]], state: 'settled', spend: [['Entertainment', 'Event catering', 820000], ['Office Supply', 'Banners and printing', 540000], ['Transportation', 'Equipment transport', 140000]] },
    { who: 'naing', daysAgo: 45, title: 'Advance – Bago delivery run', amount: 300000, state: 'outstanding' },
    { who: 'phyo', daysAgo: 12, title: 'Advance – Taunggyi distributor visit', amount: 650000, state: 'settling', spend: [['Trip', 'Flight Yangon – Heho return', 298000], ['Trip', 'Hotel, 2 nights', 176000], ['Entertainment', 'Distributor dinner', 132000]] },
    { who: 'ei', daysAgo: 9, title: 'Advance – network cabling for new office', amount: 450000, lines: [['Cat6 cable (box)', 3, 330000], ['RJ45 plugs and crimping tool', 1, 120000]], state: 'outstanding' },
    { who: 'aye', daysAgo: 3, title: 'Advance – Mawlamyine market survey', amount: 400000, lines: [['Bus ticket Yangon – Mawlamyine return', 2, 70000], ['Hotel, 3 nights', 1, 180000], ['Meals', 1, 90000], ['Local transport', 1, 60000]], state: 'submitted' },
    { who: 'zaw', daysAgo: 2, title: 'Advance – generator spare parts', amount: 750000, lines: [['Fuel filter', 4, 180000], ['Starter motor', 1, 420000], ['Fan belts', 1, 150000]], state: 'approved' },
  ];
  const stagesThrough = async (id: string, owner: string, approver: string | null, total: number, submitted: Date, upto: number) => {
    const st = await buildStages(db, ids[owner], approver, total, 'advance');
    let tt = submitted.getTime();
    const n = Math.min(upto, st.length);
    for (let i = 0; i < n; i++) {
      tt += (3 + R() * 20) * 3600e3;
      const by = approverFor(st[i]);
      await q('INSERT INTO claim_approvals (claim_id, stage, label, user_id, user_name, note, at) VALUES ($1,$2,$3,$4,$5,$6,$7)', [id, i, st[i].label, by, nameOf(by), '', new Date(tt)], db);
      await q('INSERT INTO claim_events (claim_id, user_id, user_name, action, note, at) VALUES ($1,$2,$3,$4,$5,$6)', [id, by, nameOf(by), i === st.length - 1 ? 'Approved' : `Approved (level ${i + 1} of ${st.length})`, '', new Date(tt)], db);
    }
    return { st, tt, last: n ? approverFor(st[n - 1]) : null };
  };
  for (const a of ADV) {
    const who = PEOPLE.find((p) => p.key === a.who)!, approver = who.manager ? ids[who.manager] : null;
    const reqDay = iso(new Date(todayD.getTime() - a.daysAgo * DAY)), created = at(reqDay, 9, 30);
    const advNo = await nextClaimNo(db, created, 'advance');
    const adv = (await one<Row>(`INSERT INTO claims (kind, claim_no, user_id, title, notes, approver_id, total, needed_by, created_at, updated_at) VALUES ('advance',$1,$2,$3,'',$4,$5,$6,$7,$7) RETURNING id`,
      [advNo, ids[who.key], a.title, approver, a.amount, reqDay, created], db))!.id as string;
    const advLines: [string, number, number][] = a.lines ?? [[a.title, 1, a.amount]];
    for (const [i, [d, qty, amt]] of advLines.entries()) await q('INSERT INTO claim_items (claim_id, expense_date, category_id, description, qty, amount, sort) VALUES ($1,$2,NULL,$3,$4,$5,$6)', [adv, reqDay, d, qty, amt, i], db);
    await q(`INSERT INTO claim_events (claim_id, user_id, user_name, action, note, at) VALUES ($1,$2,$3,'Cash advance requested','',$4)`, [adv, ids[who.key], who.name, created], db);
    const submitted = new Date(created.getTime() + 3600e3);
    await q(`INSERT INTO claim_events (claim_id, user_id, user_name, action, note, at) VALUES ($1,$2,$3,'Submitted','',$4)`, [adv, ids[who.key], who.name, submitted], db);
    const { st, tt, last } = await stagesThrough(adv, who.key, approver, a.amount, submitted, a.state === 'submitted' ? 0 : 99);
    if (a.state === 'submitted') {
      const col = stageColumns(st[0]);
      await q(`UPDATE claims SET status = 'submitted', submitted_at = $2, stages = $3, stage = 0, approver_id = $4, approver_role = $5 WHERE id = $1`, [adv, submitted, JSON.stringify(st), col.approverId, col.approverRole], db);
      made++; continue;
    }
    await q(`UPDATE claims SET status = 'approved', submitted_at = $2, stages = $3, stage = $4, approver_id = NULL, approver_role = NULL, decided_at = $5, decided_by = $6 WHERE id = $1`,
      [adv, submitted, JSON.stringify(st), st.length - 1, new Date(tt), last], db);
    made++;
    if (a.state === 'approved') continue;
    // Disburse: small advances from HQ petty cash, larger by bank transfer.
    const payDay = iso(new Date(Math.min(tt + 20 * 3600e3, todayD.getTime())));
    if (a.amount <= 700000) {
      if (bal.hq < a.amount + 300000) await txn('hq', 'topup', 2500000 - bal.hq, payDay, `Replenishment, cheque CHQ-${cheque++}`, 'thandar');
      await txn('hq', 'payout', -a.amount, payDay, `${advNo} · ${who.name} · Cash advance · ${a.title}`, 'nilar', adv);
      await q(`UPDATE claims SET status = 'paid', paid_at = $2, paid_by = $3, pay_method = 'petty_cash', pay_ref = $4, fund_id = $5, pay_amount = $6 WHERE id = $1`, [adv, at(payDay, 14), ids.nilar, `PV-A${200 + made}`, funds.hq, a.amount], db);
      await q(`INSERT INTO claim_events (claim_id, user_id, user_name, action, note, at) VALUES ($1,$2,'Nilar Aung','Disbursed by Petty cash',$3,$4)`, [adv, ids.nilar, `PV-A${200 + made}`, at(payDay, 14)], db);
    } else {
      await q(`UPDATE claims SET status = 'paid', paid_at = $2, paid_by = $3, pay_method = 'bank', pay_ref = $4, pay_amount = $5 WHERE id = $1`, [adv, at(payDay, 15), ids.thandar, `TRX-A${700000 + made}`, a.amount], db);
      await q(`INSERT INTO claim_events (claim_id, user_id, user_name, action, note, at) VALUES ($1,$2,'Thandar Win','Disbursed by Bank transfer',$3,$4)`, [adv, ids.thandar, `TRX-A${700000 + made}`, at(payDay, 15)], db);
    }
    if (!a.spend) continue;
    // The settlement claim: what was actually spent, linked to the advance.
    const spentDay = iso(new Date(Math.min(new Date(`${payDay}T00:00:00Z`).getTime() + 5 * DAY, todayD.getTime())));
    const cCreated = at(spentDay, 17), total = a.spend.reduce((t, x) => t + x[2], 0);
    const claimNo = await nextClaimNo(db, cCreated);
    const cl = (await one<Row>(`INSERT INTO claims (claim_no, user_id, title, notes, approver_id, total, advance_id, created_at, updated_at) VALUES ($1,$2,$3,'',$4,$5,$6,$7,$7) RETURNING id`,
      [claimNo, ids[who.key], `Settlement of ${advNo} – ${a.title.replace(/^Advance – /, '')}`, approver, total, adv, cCreated], db))!.id as string;
    for (const [i, [cat, desc, amt]] of a.spend.entries()) await q('INSERT INTO claim_items (claim_id, expense_date, category_id, description, amount, sort, invoice_no) VALUES ($1,$2,$3,$4,$5,$6,$7)', [cl, spentDay, cats[cat] ?? null, desc, amt, i, `INV-${100000 + Math.floor(R() * 900000)}`], db);
    await q(`INSERT INTO attachments (claim_id, filename, mime, size, data, uploaded_by, created_at) VALUES ($1,'receipts.pdf','application/pdf',0,$2,$3,$4)`, [cl, receiptPdf('Various merchants', claimNo, spentDay, a.spend.map((x) => [x[1], x[2]]), s.currency), ids[who.key], cCreated], db);
    await q(`UPDATE attachments SET size = length(data) WHERE claim_id = $1`, [cl], db);
    await q(`INSERT INTO claim_events (claim_id, user_id, user_name, action, note, at) VALUES ($1,$2,$3,'Created','',$4), ($1,$2,$3,'Submitted','',$5)`, [cl, ids[who.key], who.name, cCreated, new Date(cCreated.getTime() + 1800e3)], db);
    const sub2 = new Date(cCreated.getTime() + 1800e3);
    const r2 = await stagesThrough(cl, who.key, approver, total, sub2, a.state === 'settling' ? 0 : 99);
    if (a.state === 'settling') {
      const col = stageColumns(r2.st[0]);
      await q(`UPDATE claims SET status = 'submitted', submitted_at = $2, stages = $3, stage = 0, approver_id = $4, approver_role = $5 WHERE id = $1`, [cl, sub2, JSON.stringify(r2.st), col.approverId, col.approverRole], db);
      made++; continue;
    }
    const diff = total - a.amount, setDay = iso(new Date(Math.min(r2.tt + 24 * 3600e3, todayD.getTime())));
    if (diff !== 0) {
      if (diff > 0 && bal.hq < diff + 300000) await txn('hq', 'topup', 2500000 - bal.hq, setDay, `Replenishment, cheque CHQ-${cheque++}`, 'thandar');
      await txn('hq', diff > 0 ? 'payout' : 'return', -diff, setDay, `${claimNo} · ${who.name} · ${diff > 0 ? 'Settlement, balance paid' : 'Settlement, unused advance returned'}`, 'nilar', cl);
    }
    await q(`UPDATE claims SET status = 'paid', submitted_at = $2, stages = $3, stage = $4, approver_id = NULL, approver_role = NULL, decided_at = $5, decided_by = $6,
               paid_at = $7, paid_by = $8, pay_method = 'petty_cash', pay_ref = $9, fund_id = $10, pay_amount = $11 WHERE id = $1`,
      [cl, sub2, JSON.stringify(r2.st), r2.st.length - 1, new Date(r2.tt), r2.last, at(setDay, 15), ids.nilar, `PV-S${300 + made}`, diff !== 0 ? funds.hq : null, diff], db);
    await q(`INSERT INTO claim_events (claim_id, user_id, user_name, action, note, at) VALUES ($1,$2,'Nilar Aung',$3,'',$4)`, [cl, ids.nilar, diff > 0 ? 'Settled: difference paid by Petty cash' : diff < 0 ? 'Settled: unused advance returned by Petty cash' : 'Settled: no difference', at(setDay, 15)], db);
    await q(`UPDATE claims SET status = 'settled', settled_at = $2 WHERE id = $1`, [adv, at(setDay, 15)], db);
    await q(`INSERT INTO claim_events (claim_id, user_id, user_name, action, note, at) VALUES ($1,$2,'Nilar Aung',$3,$4,$5)`,
      [adv, ids.nilar, `Settled by ${claimNo}`, diff > 0 ? `Company paid the difference: ${diff.toLocaleString()}` : diff < 0 ? `Employee returned: ${(-diff).toLocaleString()}` : 'Expenses equal the advance', at(setDay, 15)], db);
    made++;
  }

  // A monthly cash count that was slightly short, as happens in real life.
  await txn('hq', 'adjust', -3500, iso(new Date(todayD.getTime() - 35 * DAY)), 'Monthly cash count: short by coins', 'nilar');

  /* The Cash Book: small office expenses the custodian pays straight from the cash (like the company's Sept 2026 Cashbook),
     some for a project, over the last four months, with cash income whenever the cash runs low. */
  const projectId: Record<string, string> = {};
  const dayOff = (n: number) => iso(new Date(todayD.getTime() + n * DAY));
  const PROJ: [string, string, string, string, number | null, number, number | null, string, string][] = [
    // name, code, client, manager, budget, start (days from today), end, status, description
    ['MPT Project', 'MPT-2026', 'Myanma Posts and Telecommunications', 'kyaw', 6000000, -150, 60, 'active', 'Network site surveys and installation support for MPT in Yangon.'],
    ['Solar EPC – Bago', 'SEPC-BGO', 'Bago Industrial Zone', 'hla', 12000000, -120, 120, 'active', 'Engineering, procurement and construction of a 500 kW rooftop solar plant.'],
    ['Head Office Renovation', 'HO-RENO', 'Internal', 'thandar', 3500000, -60, 30, 'on_hold', 'Meeting room, cabling and furniture for the new floor.'],
    ['Yangon Trade Fair 2025', 'TF-2025', 'Internal', 'may', 2500000, -400, -330, 'closed', 'Stand, travel and catering for the 2025 trade fair.'],
  ];
  for (const [name, code, client, mgr, budget, start, end, status, desc] of PROJ) {
    await q(`INSERT INTO projects (name, code, client, manager_id, budget, start_date, end_date, status, description, active, demo) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true)
             ON CONFLICT (name) DO NOTHING`, [name, code, client, ids[mgr], budget, dayOff(start), end === null ? null : dayOff(end), status, desc, status !== 'closed'], db);
    projectId[name] = (await one<Row>('SELECT id FROM projects WHERE name = $1', [name], db))!.id;
  }
  const CB: [string, string, number, number, string?][] = [
    ['Transportation', 'Taxi charges (Office to MPT)', 8000, 15000, 'MPT Project'], ['Transportation', 'Taxi charges (MPT to Office)', 8000, 15000, 'MPT Project'],
    ['Transportation', 'Taxi charges (Office to Bank)', 6000, 12000], ['Transportation', 'Deli fees (documents to client)', 3000, 6000],
    ['Kitchen Supply', 'Coffee mix and sugar for office', 18000, 42000], ['Kitchen Supply', 'Drinking water (20 L bottles)', 6000, 15000],
    ['Office Supply', 'A4 paper and pens', 15000, 45000], ['Office Supply', 'Printer toner', 45000, 95000], ['Office Furniture', 'Office chair', 85000, 160000],
    ['Computer Repair', 'Laptop keyboard replacement', 45000, 90000], ['Tower & Electric Bill', 'Electric bill (office)', 120000, 260000],
    ['Electric (EPC)', 'Cable and breakers for site', 60000, 180000, 'Solar EPC – Bago'], ['Trip', 'Bus ticket to Bago site', 12000, 25000, 'Solar EPC – Bago'],
    ['Entertainment', 'Snacks for client meeting', 15000, 45000], ['Project Expense', 'Site survey materials', 30000, 90000, 'MPT Project'], ['Others', 'Photocopy and binding', 5000, 15000],
  ];
  let made2 = 0;
  for (let m = 3; m >= 0; m--) {
    const ms = new Date(Date.UTC(todayD.getUTCFullYear(), todayD.getUTCMonth() - m, 1));
    const dim = new Date(Date.UTC(ms.getUTCFullYear(), ms.getUTCMonth() + 1, 0)).getUTCDate();
    const n = 14 + Math.floor(R() * 8);
    const days = Array.from({ length: n }, () => 1 + Math.floor(R() * dim)).sort((a, b) => a - b);
    for (const dom of days) {
      const d = new Date(ms.getTime() + (dom - 1) * DAY);
      if (d > todayD) continue;
      const day = iso(d);
      const [cat, desc, lo, hi, proj] = pick(CB);
      const amount = between(lo, hi, 500);
      if (bal.hq < amount + 300000) await txn('hq', 'topup', 2500000 - bal.hq, day, `Cheque CHQ-${cheque++}`, 'thandar');
      const ym = day.slice(0, 7).replace('-', '');
      const k = (await one<Row>(`INSERT INTO claim_counters (scope, n) VALUES ($1, 1) ON CONFLICT (scope) DO UPDATE SET n = claim_counters.n + 1 RETURNING n`, [`cashbook:${ym}`], db))!.n;
      const paid = at(day, 11);
      const cl = (await one<Row>(`INSERT INTO claims (claim_no, source, user_id, title, status, total, created_at, updated_at, submitted_at, decided_at, decided_by, paid_at, paid_by, pay_method, fund_id, pay_amount)
                                  VALUES ($1,'cashbook',$2,$3,'paid',$4,$5,$5,$5,$5,$2,$5,$2,'petty_cash',$6,$4) RETURNING id`, [`CB-${ym}-${String(k).padStart(3, '0')}`, ids.nilar, desc, amount, paid, funds.hq], db))!.id as string;
      await q('INSERT INTO claim_items (claim_id, expense_date, category_id, project_id, description, amount) VALUES ($1,$2,$3,$4,$5,$6)', [cl, day, cats[cat] ?? null, proj ? projectId[proj] : null, desc, amount], db);
      await q(`INSERT INTO claim_events (claim_id, user_id, user_name, action, at) VALUES ($1,$2,'Nilar Aung','Recorded in the cash book',$3)`, [cl, ids.nilar, paid], db);
      await txn('hq', 'payout', -amount, day, desc, 'nilar', cl);
      made2++;
    }
  }
  // Link a share of recent Sales and Operations claims, and some advances, to the projects (their lines follow).
  await q(`UPDATE claims c SET project_id = $1 FROM users u WHERE u.id = c.user_id AND u.demo AND u.department = 'Sales' AND c.kind = 'claim' AND c.source = 'claim'
             AND c.created_at > now() - interval '140 days' AND abs(hashtext(c.id::text)) % 3 = 0`, [projectId['MPT Project']], db);
  await q(`UPDATE claims c SET project_id = $1 FROM users u WHERE u.id = c.user_id AND u.demo AND u.department = 'Operations' AND c.kind = 'claim' AND c.source = 'claim'
             AND c.created_at > now() - interval '110 days' AND abs(hashtext(c.id::text)) % 2 = 0`, [projectId['Solar EPC – Bago']], db);
  await q(`UPDATE claims c SET project_id = $1 FROM users u WHERE u.id = c.user_id AND u.demo AND u.department = 'Marketing' AND c.kind = 'claim' AND c.source = 'claim'
             AND c.created_at BETWEEN now() - interval '400 days' AND now() - interval '320 days'`, [projectId['Yangon Trade Fair 2025']], db);
  const ADV_PROJECT: [string, string][] = [['generator spare parts', 'Solar EPC – Bago'], ['Bago delivery run', 'Solar EPC – Bago'], ['network cabling', 'Head Office Renovation'], ['Mawlamyine market survey', 'MPT Project']];
  for (const [t, name] of ADV_PROJECT) await q(`UPDATE claims SET project_id = $2 WHERE kind = 'advance' AND title LIKE $1 AND user_id IN (SELECT id FROM users WHERE demo)`, [`%${t}%`, projectId[name]], db);
  await q(`UPDATE claims s SET project_id = a.project_id FROM claims a WHERE s.advance_id = a.id AND a.project_id IS NOT NULL AND s.project_id IS NULL`, [], db);
  await q(`UPDATE claim_items i SET project_id = c.project_id FROM claims c WHERE c.id = i.claim_id AND c.project_id IS NOT NULL AND i.project_id IS NULL`, [], db);
  return { people: PEOPLE.length, claims: made + made2 };
}

export type DemoAction = 'load' | 'reset' | 'remove';
export async function runDemo(user: PublicUser, action: DemoAction) {
  if (user.role !== 'admin') throw new HttpError(403, 'forbidden', 'Only an admin can change demo data.');
  return tx(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(825003)'); // one demo job at a time
    const loaded = !!(await one('SELECT 1 FROM users WHERE demo LIMIT 1', [], db));
    if (action === 'load' && loaded) throw new HttpError(409, 'loaded', 'Demo data is already loaded. Use Reset to start it again.');
    if (action !== 'load') await removeDemo(db);
    if (action !== 'remove') await loadDemo(db);
    return action;
  });
}
