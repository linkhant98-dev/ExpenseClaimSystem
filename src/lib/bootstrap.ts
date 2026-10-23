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
  });
}
