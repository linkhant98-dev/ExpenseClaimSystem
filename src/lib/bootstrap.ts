import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { SCHEMA_SQL } from './schema';
import { tx } from './db';
import { defaultSettings, getSettings, saveSettings } from './settings';
import { DEFAULT_CATEGORIES, DEFAULT_PAY_METHODS, OLD_CATEGORY_GROUPS } from './seed';
import { migrateThreshold } from './approvals';
import { DEFAULT_ROLES } from './perms';


let readyPromise: Promise<void> | null = null;

/** Creates the tables, settings, categories and the first admin on first use. Once per server process. */
export function ready(): Promise<void> {
  if (!readyPromise) readyPromise = init().catch((e) => { readyPromise = null; throw e; });
  return readyPromise;
}

async function init() {
  await tx(async (db) => {
    // One instance at a time (several serverless instances may start together).
    await db.query('SELECT pg_advisory_xact_lock(825001)');
    await db.query(SCHEMA_SQL);
    await db.query('INSERT INTO settings (id, data) VALUES (1, $1) ON CONFLICT (id) DO NOTHING', [JSON.stringify(defaultSettings())]);
    for (const r of DEFAULT_ROLES) {
      await db.query('INSERT INTO roles (key, name, description, permissions, system) VALUES ($1,$2,$3,$4,true) ON CONFLICT (key) DO NOTHING',
        [r.key, r.name, r.description, r.permissions]);
    }
    const { rows: [c] } = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM categories');
    if (c.n === 0) {
      for (const [i, [group, name]] of DEFAULT_CATEGORIES.entries()) await db.query('INSERT INTO categories (name, group_name, sort) VALUES ($1, $2, $3)', [name, group, i]);
    }
    for (const [i, m] of DEFAULT_PAY_METHODS.entries()) {
      await db.query('INSERT INTO payment_methods (key, name, kind, ref_label, sort) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (key) DO NOTHING', [m.key, m.name, m.kind, m.refLabel, i]);
    }
    // Departments typed on people before the list existed become list entries.
    await db.query(`INSERT INTO departments (name) SELECT DISTINCT department FROM users WHERE department <> '' ON CONFLICT (name) DO NOTHING`);
    const s = await getSettings(db);
    if (await migrateThreshold(db, s.highValueThreshold)) await saveSettings({ highValueThreshold: 0 }, db);
    // Categories v2: the cash-book categories and groups. Old categories keep their history, get a group, and are
    // hidden from pickers if nothing uses them.
    if ((s.catsVersion ?? 1) < 2) {
      for (const [i, [group, name]] of DEFAULT_CATEGORIES.entries()) {
        await db.query(`INSERT INTO categories (name, group_name, sort) VALUES ($1, $2, $3) ON CONFLICT (name) DO UPDATE SET group_name = CASE WHEN categories.group_name = '' THEN EXCLUDED.group_name ELSE categories.group_name END`, [name, group, i]);
      }
      for (const [name, group] of Object.entries(OLD_CATEGORY_GROUPS)) {
        await db.query(`UPDATE categories SET group_name = $2, sort = sort + 100 WHERE name = $1 AND group_name = ''`, [name, group]);
        await db.query(`UPDATE categories SET active = false WHERE name = $1 AND NOT EXISTS (SELECT 1 FROM claim_items i WHERE i.category_id = categories.id)`, [name]);
      }
      await db.query(`UPDATE categories SET group_name = name WHERE group_name = ''`);
      await saveSettings({ catsVersion: 2 }, db);
    }
    // v2: everyone who can create claims can also request cash advances (existing roles; admin can change it after).
    if ((s.permsVersion ?? 1) < 2) {
      await db.query(`UPDATE roles SET permissions = array_append(permissions, 'advance.request') WHERE 'claim.create' = ANY(permissions) AND NOT 'advance.request' = ANY(permissions)`);
      await saveSettings({ permsVersion: 2 }, db);
    }
    // v2 of the workflow (Nov 2026): cash advances get their own approval route (Manager → Director → Chief Accountant,
    // then the Cashier pays); existing levels stay on expense claims. Numbers become monthly (EC-2026-11-001) unless the
    // company had chosen its own format. The voucher gets a "Claimed by" place for the claimant's signature.
    if ((s.flowVersion ?? 1) < 2) {
      await db.query(`UPDATE roles SET system = true WHERE key = 'director'`);
      await db.query(`ALTER TABLE roles ADD COLUMN IF NOT EXISTS demo boolean NOT NULL DEFAULT false`);
      await db.query(`UPDATE roles SET demo = false WHERE key = 'director'`);
      await db.query(`UPDATE approval_rules SET applies_to = 'claim' WHERE applies_to = 'all'`);
      const { rows: [a] } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM approval_rules WHERE applies_to IN ('advance','all')`);
      if (a.n === 0) {
        await db.query(`INSERT INTO approval_rules (min_amount, approver_type, role_key, label, applies_to, created_at) VALUES (0, 'role', 'director', 'Director approval', 'advance', now())`);
        await db.query(`INSERT INTO approval_rules (min_amount, approver_type, role_key, label, applies_to, created_at) VALUES (0, 'role', 'finance', 'Chief Accountant (CA)', 'advance', now() + interval '1 second')`);
      }
      const patch: Record<string, unknown> = { flowVersion: 2 };
      if (!s.claimNoFormat || s.claimNoFormat === 'EC-{YYYY}-{SEQ5}') patch.claimNoFormat = 'EC-{YYYY}-{MM}-{SEQ3}';
      if (!s.advanceNoFormat || s.advanceNoFormat === 'CA-{YYYY}-{SEQ5}') patch.advanceNoFormat = 'CA-{YYYY}-{MM}-{SEQ3}';
      if (Array.isArray(s.settleSigners)) patch.settleSigners = s.settleSigners.map((x) => (x.label === 'Executive Director' && x.who === 'level3' ? { ...x, who: 'level2' } : x.label === 'Chief Accountant' && x.who === 'level2' ? { ...x, who: 'level3' } : x));
      await saveSettings(patch, db);
    }
    // v3: the claimant has fixed Name / Signature fields on the voucher, so the "Claimed by" place v2 added is dropped.
    if ((s.flowVersion ?? 1) < 3) {
      const now = await getSettings(db);
      await saveSettings({ flowVersion: 3, voucherSigners: now.voucherSigners.filter((x) => !(x.who === 'claimant' && x.label === 'Claimed by')) }, db);
    }
    if ((s.permsVersion ?? 1) < 3) {
      // Project master: whoever manages categories (finance) also manages projects.
      await db.query(`UPDATE roles SET permissions = array_append(permissions, 'project.manage') WHERE 'category.manage' = ANY(permissions) AND NOT 'project.manage' = ANY(permissions)`);
      await saveSettings({ permsVersion: 3 }, db);
    }
    const { rows: [u] } = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM users');
    if (u.n === 0) {
      const username = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
      const password = process.env.ADMIN_PASSWORD || 'admin';
      await db.query(`INSERT INTO users (username, name, role, password_hash, default_pw) VALUES ($1, 'Administrator', 'admin', $2, $3)`,
        [username, await bcrypt.hash(password, 10), password === 'admin']);
    }
    await adminReset(db);
  });
}

/* Locked out of the admin account? Set ADMIN_RESET_PASSWORD (6+ characters) in the hosting environment (e.g. Vercel →
   Settings → Environment Variables) and redeploy: the admin (ADMIN_USERNAME, default "admin") gets that password, is
   unlocked and re-activated, and must change it after signing in. Each value is applied once; remove the variable after. */
async function adminReset(db: Parameters<Parameters<typeof tx>[0]>[0]) {
  const password = process.env.ADMIN_RESET_PASSWORD;
  if (!password || password.length < 6) return;
  const username = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
  const fingerprint = createHash('sha256').update(`expense-claims-admin-reset:${username}:${password}`).digest('hex');
  const done = await db.query('INSERT INTO admin_resets (fingerprint, username) VALUES ($1, $2) ON CONFLICT (fingerprint) DO NOTHING RETURNING fingerprint', [fingerprint, username]);
  if (!done.rowCount) return; // this value was applied before
  const hash = await bcrypt.hash(password, 10);
  const r = await db.query(`UPDATE users SET password_hash = $2, default_pw = true, failed_count = 0, locked_until = NULL, active = true, role = 'admin' WHERE username = $1`, [username, hash]);
  if (!r.rowCount) await db.query(`INSERT INTO users (username, name, role, password_hash, default_pw) VALUES ($1, 'Administrator', 'admin', $2, true)`, [username, hash]);
  // Sign the account out everywhere, so only the person who set the variable gets in with it.
  await db.query(`DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE username = $1)`, [username]);
  console.log(`[admin reset] password reset for "${username}" from ADMIN_RESET_PASSWORD`);
}
