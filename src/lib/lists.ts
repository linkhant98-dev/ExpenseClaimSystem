/* Admin-managed lists: departments, payment methods, and claim numbering. */
import { one, q, type Db } from './db';
import { HttpError } from './http';
import { getSettings } from './settings';
import { counterScope, formatClaimNo } from './claimno';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

/* ---------- departments ---------- */
export interface Department { id: string; name: string; active: boolean; people: number }
export async function listDepartments(all = true): Promise<Department[]> {
  return (await q<Row>(`SELECT d.*, (SELECT count(*)::int FROM users u WHERE u.department = d.name AND u.active) AS people FROM departments d
                         ${all ? '' : 'WHERE d.active'} ORDER BY d.sort, d.name`)).map((r) => ({ id: r.id, name: r.name, active: r.active, people: r.people }));
}
export async function saveDepartment(b: { name: string; active: boolean }, id?: string) {
  const name = b.name.trim();
  if (!id) { await q('INSERT INTO departments (name, active, sort) VALUES ($1,$2,(SELECT COALESCE(max(sort),0)+1 FROM departments))', [name, b.active]); return; }
  const old = await one<Row>('SELECT name FROM departments WHERE id = $1', [id]);
  if (!old) throw new HttpError(404, 'not_found', 'Department not found.');
  await q('UPDATE departments SET name = $2, active = $3 WHERE id = $1', [id, name, b.active]);
  // People keep their department when it is renamed.
  if (old.name !== name) await q('UPDATE users SET department = $2 WHERE department = $1', [old.name, name]);
}

/* ---------- payment methods ---------- */
export interface PayMethodDef { key: string; name: string; kind: 'petty_cash' | 'other'; refLabel: string; active: boolean }
export async function listPayMethods(all = true): Promise<PayMethodDef[]> {
  return (await q<Row>(`SELECT * FROM payment_methods ${all ? '' : 'WHERE active'} ORDER BY sort, name`))
    .map((r) => ({ key: r.key, name: r.name, kind: r.kind, refLabel: r.ref_label, active: r.active }));
}
export async function payMethod(key: string, db?: Db) {
  const r = await one<Row>('SELECT * FROM payment_methods WHERE key = $1', [key], db);
  return r ? { key: r.key as string, name: r.name as string, kind: r.kind as 'petty_cash' | 'other', active: r.active as boolean } : null;
}
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30) || 'method';
export async function savePayMethod(b: { name: string; refLabel: string; active: boolean }, key?: string) {
  if (key) {
    const r = await one('UPDATE payment_methods SET name = $2, ref_label = $3, active = $4 WHERE key = $1 RETURNING key', [key, b.name.trim(), b.refLabel.trim() || 'Reference', b.active]);
    if (!r) throw new HttpError(404, 'not_found', 'Payment method not found.');
    return;
  }
  let k = slug(b.name);
  for (let n = 2; await one('SELECT 1 FROM payment_methods WHERE key = $1', [k]); n++) k = `${slug(b.name)}_${n}`;
  await q(`INSERT INTO payment_methods (key, name, kind, ref_label, active, sort) VALUES ($1,$2,'other',$3,$4,(SELECT COALESCE(max(sort),0)+1 FROM payment_methods))`,
    [k, b.name.trim(), b.refLabel.trim() || 'Reference', b.active]);
}

/* ---------- projects (the "MPT Project" sheet: expenses tagged to a client project) ---------- */
export interface Project { id: string; name: string; active: boolean; used: number }
export async function listProjects(all = true): Promise<Project[]> {
  return (await q<Row>(`SELECT p.*, (SELECT count(*)::int FROM claim_items i WHERE i.project_id = p.id) AS used FROM projects p ${all ? '' : 'WHERE p.active'} ORDER BY p.active DESC, p.name`))
    .map((r) => ({ id: r.id, name: r.name, active: r.active, used: r.used }));
}
export async function saveProject(b: { name: string; active: boolean }, id?: string) {
  if (id) {
    const r = await one('UPDATE projects SET name = $2, active = $3 WHERE id = $1 RETURNING id', [id, b.name.trim(), b.active]);
    if (!r) throw new HttpError(404, 'not_found', 'Project not found.');
  } else await q('INSERT INTO projects (name, active) VALUES ($1, $2)', [b.name.trim(), b.active]);
}

/* ---------- claim numbers ---------- */
/** The next free claim number (for a date, so demo claims from last year get last year's numbers). Skips numbers already used. */
export async function nextClaimNo(db: Db, now = new Date(), kind: 'claim' | 'advance' = 'claim') {
  const st = await getSettings(db);
  const fmt = kind === 'advance' ? st.advanceNoFormat || 'CA-{YYYY}-{SEQ5}' : st.claimNoFormat || 'EC-{YYYY}-{SEQ5}';
  // Advances keep their own running number.
  const scope = (kind === 'advance' ? 'advance:' : '') + counterScope(fmt, now);
  for (let tries = 0; tries < 1000; tries++) {
    const r = await one<{ n: number }>(`INSERT INTO claim_counters (scope, n) VALUES ($1, 1) ON CONFLICT (scope) DO UPDATE SET n = claim_counters.n + 1 RETURNING n`, [scope], db);
    const no = formatClaimNo(fmt, now, r!.n);
    if (!(await one('SELECT 1 FROM claims WHERE claim_no = $1', [no], db))) return no;
  }
  throw new HttpError(500, 'claim_no', 'Could not find a free claim number. Check the claim number format in Settings.');
}
