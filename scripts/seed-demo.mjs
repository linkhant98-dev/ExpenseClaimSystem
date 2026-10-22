// Loads demo data (company, people, roles, petty cash, ~17 claims across the year) into a FRESH local database.
// Usage: start the app (npm run dev), then: node scripts/seed-demo.mjs http://localhost:3000
// Demo people sign in with password demo123; admin keeps admin/admin. Never run this against the live site.
import { readFileSync } from 'node:fs';
const BASE = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '');
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) { console.error('Refusing: demo data is only for a local copy (http://localhost:PORT).'); process.exit(1); }
const B = `${BASE}/api/`;
const jar = {};
async function call(who, path, opts = {}) {
  const headers = { cookie: jar[who] || '', origin: BASE };
  let body = opts.body;
  if (body && !(body instanceof FormData)) { headers['content-type'] = 'application/json'; body = JSON.stringify(body); }
  const r = await fetch(B + path, { method: opts.method || (body ? 'POST' : 'GET'), headers, body });
  const sc = r.headers.get('set-cookie'); if (sc) jar[who] = sc.split(';')[0];
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${path} ${r.status} ${JSON.stringify(j)}`);
  return j;
}
await call('admin', 'auth/login', { body: { username: 'admin', password: 'admin' } });
await call('admin', 'settings', { method: 'PUT', body: { companyName: 'Sunfix', currency: 'MMK' } });
await call('admin', 'approval-rules', { body: { minAmount: 500000, kind: 'team', label: 'Finance final approval' } });
const cats = Object.fromEntries((await call('admin', 'categories')).categories.map((c) => [c.name, c.id]));
for (const [n, b] of [['Travel', 3000000], ['Meals', 1200000], ['Office Supplies', 800000], ['Fuel', 1500000]])
  await call('admin', `categories/${cats[n]}`, { method: 'PUT', body: { name: n, yearlyBudget: b, active: true } });
await call('admin', 'roles', { body: { name: 'Cashier', description: 'Pays approved claims from petty cash', permissions: ['claim.create', 'claim.pay', 'petty.view'] } });
const mk = async (u) => (await call('admin', 'users', { body: { password: 'demo123', email: '', telegramChatId: '', ...u } })).user;
const fin = await mk({ username: 'thandar', name: 'Thandar Win', role: 'finance', department: 'Finance' });
const mgr = await mk({ username: 'kyaw', name: 'Kyaw Zin', role: 'approver', department: 'Sales' });
const ops = await mk({ username: 'hla', name: 'Hla Myint', role: 'approver', department: 'Operations' });
await mk({ username: 'nilar', name: 'Nilar Aung', role: 'cashier', department: 'Finance' });
const aye = await mk({ username: 'aye', name: 'Aye Aye Mon', role: 'employee', department: 'Sales', approverId: mgr.id });
const min = await mk({ username: 'min', name: 'Min Thu', role: 'employee', department: 'Sales', approverId: mgr.id });
const zaw = await mk({ username: 'zaw', name: 'Zaw Lin', role: 'employee', department: 'Operations', approverId: ops.id });
for (const u of ['thandar', 'kyaw', 'hla', 'nilar', 'aye', 'min', 'zaw']) await call(u, 'auth/login', { body: { username: u, password: 'demo123' } });

const fund = (await call('thandar', 'funds', { body: { name: 'Head Office Petty Cash', custodianId: fin.id, floatAmount: 1500000, lowThreshold: 300000, openingBalance: 1500000 } })).fund;
await call('thandar', 'funds', { body: { name: 'Mandalay Branch Cash', custodianId: ops.id, floatAmount: 500000, lowThreshold: 100000, openingBalance: 500000 } });
const receipt = readFileSync(new URL('../public/icon-512.png', import.meta.url));
const approverOf = { aye: mgr.id, min: mgr.id, zaw: ops.id };
const firstOf = { aye: 'kyaw', min: 'kyaw', zaw: 'hla' };
let topups = 0;
async function claim(who, title, items, end, pay) {
  const { id } = await call(who, 'claims', { body: { title, notes: '', approverId: approverOf[who], items: items.map(([d, c, desc, a]) => ({ expenseDate: d, categoryId: cats[c], description: desc, amount: a })) } });
  const fd = new FormData(); fd.append('file', new Blob([receipt], { type: 'image/png' }), 'receipt.png');
  await call(who, `claims/${id}/attachments`, { body: fd });
  if (end === 'draft') return;
  await call(who, `claims/${id}/action`, { body: { action: 'submit' } });
  if (end === 'pending') return;
  if (end === 'rejected') { await call(firstOf[who], `claims/${id}/action`, { body: { action: 'reject', note: 'Please attach the hotel invoice, not the booking screenshot.' } }); return; }
  const r = await call(firstOf[who], `claims/${id}/action`, { body: { action: 'approve', note: '' } });
  if (end === 'final') return;
  if (r.claim.status === 'submitted') await call('thandar', `claims/${id}/action`, { body: { action: 'approve', note: 'OK' } });
  if (end === 'approved') return;
  const total = items.reduce((s, i) => s + i[3], 0);
  if (pay === 'petty_cash') {
    const f = (await call('thandar', 'funds')).funds.find((x) => x.id === fund.id);
    if (f.balance < total) { await call('thandar', `funds/${fund.id}/txns`, { body: { kind: 'topup', amount: f.floatAmount - f.balance, date: items[0][0], note: `Cheque HO-${100 + ++topups}` } }); }
  }
  await call(pay === 'petty_cash' ? 'nilar' : 'thandar', `claims/${id}/action`, { body: { action: 'pay', pay: { method: pay, fundId: pay === 'petty_cash' ? fund.id : null, ref: pay === 'bank' ? `KBZ-${Math.floor(Math.random() * 90000 + 10000)}` : `PV-${Math.floor(Math.random() * 900 + 100)}`, date: items[items.length - 1][0] } } });
}
const P = 'paid';
await claim('aye', 'Yangon client visits – January', [['2026-01-12', 'Transport / Taxi', 'Grab to Hlaing Tharyar client', 18000], ['2026-01-12', 'Meals', 'Lunch with City Mart buyer', 65000], ['2026-01-20', 'Transport / Taxi', 'Taxi to Thilawa', 32000]], P, 'petty_cash');
await claim('zaw', 'Generator fuel – January', [['2026-01-25', 'Fuel', 'Diesel 40L for office generator', 152000]], P, 'petty_cash');
await claim('min', 'Mandalay sales trip', [['2026-02-09', 'Travel', 'Bus ticket Yangon–Mandalay return', 76000], ['2026-02-09', 'Accommodation', 'Hotel 2 nights', 180000], ['2026-02-10', 'Meals', 'Dinner with distributor', 95000]], P, 'bank');
await claim('aye', 'Office supplies – March', [['2026-03-04', 'Office Supplies', 'A4 paper 10 reams', 85000], ['2026-03-04', 'Office Supplies', 'Printer toner', 120000]], P, 'petty_cash');
await claim('zaw', 'Warehouse repairs', [['2026-03-18', 'Repairs & Maintenance', 'Roof leak repair, labour + materials', 420000]], P, 'bank');
await claim('min', 'April fuel & parking', [['2026-04-07', 'Fuel', 'Company car fuel', 95000], ['2026-04-15', 'Transport / Taxi', 'Parking fees', 12000]], P, 'petty_cash');
await claim('aye', 'Trade fair Naypyitaw', [['2026-05-21', 'Travel', 'Flight YGN–NPT return', 310000], ['2026-05-21', 'Accommodation', 'Hotel 3 nights', 360000], ['2026-05-22', 'Client Entertainment', 'Dinner for 6 buyers', 240000]], P, 'bank');
await claim('zaw', 'Staff training materials', [['2026-06-10', 'Training', 'Food safety course fees (4 staff)', 280000]], P, 'bank');
await claim('min', 'July client lunches', [['2026-07-03', 'Meals', 'Lunch with Ocean buyer', 58000], ['2026-07-17', 'Meals', 'Lunch with Capital buyer', 72000]], P, 'petty_cash');
await claim('aye', 'Phone & internet – August', [['2026-08-01', 'Phone & Internet', 'MPT top-up for sales calls', 30000], ['2026-08-01', 'Phone & Internet', 'Mobile data pack', 15000]], P, 'petty_cash');
await claim('zaw', 'Delivery van service', [['2026-09-05', 'Repairs & Maintenance', 'Van service and brake pads', 265000], ['2026-09-05', 'Fuel', 'Diesel', 110000]], P, 'petty_cash');
await claim('min', 'September Mandalay visit', [['2026-09-22', 'Travel', 'Bus return', 80000], ['2026-09-23', 'Meals', 'Meals 2 days', 54000]], P, 'petty_cash');
await claim('aye', 'October client visits', [['2026-10-06', 'Transport / Taxi', 'Grab rides (5 trips)', 46000], ['2026-10-08', 'Meals', 'Coffee meeting with new client', 22000]], 'approved');
await claim('zaw', 'New office chairs', [['2026-10-12', 'Office Supplies', '6 office chairs', 780000]], 'final');
await claim('min', 'Bago distributor trip', [['2026-10-14', 'Travel', 'Car hire with driver', 150000], ['2026-10-14', 'Meals', 'Lunch', 25000]], 'pending');
await claim('aye', 'Hotel – Taunggyi', [['2026-10-02', 'Accommodation', 'Hotel 1 night (booking screenshot)', 95000]], 'rejected');
await claim('zaw', 'Cleaning supplies', [['2026-10-18', 'Office Supplies', 'Detergent, mops, bins', 48000]], 'draft');
console.log('Demo data loaded. Sign in as admin/admin, or thandar, kyaw, hla, nilar, aye, min, zaw with demo123.');
