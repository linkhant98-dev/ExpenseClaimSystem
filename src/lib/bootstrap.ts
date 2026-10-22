import bcrypt from 'bcryptjs';
import { SCHEMA_SQL } from './schema';
import { tx } from './db';
import { defaultSettings, getSettings, saveSettings } from './settings';
import { DEFAULT_PAY_METHODS } from './lists';
import { migrateThreshold } from './approvals';
import { DEFAULT_ROLES } from './perms';

const DEFAULT_CATEGORIES = ['Travel', 'Transport / Taxi', 'Fuel', 'Meals', 'Accommodation', 'Office Supplies', 'Phone & Internet', 'Client Entertainment', 'Repairs & Maintenance', 'Training', 'Others'];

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
      for (const [i, name] of DEFAULT_CATEGORIES.entries()) await db.query('INSERT INTO categories (name, sort) VALUES ($1, $2)', [name, i]);
    }
    for (const [i, m] of DEFAULT_PAY_METHODS.entries()) {
      await db.query('INSERT INTO payment_methods (key, name, kind, ref_label, sort) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (key) DO NOTHING', [m.key, m.name, m.kind, m.refLabel, i]);
    }
    // Departments typed on people before the list existed become list entries.
    await db.query(`INSERT INTO departments (name) SELECT DISTINCT department FROM users WHERE department <> '' ON CONFLICT (name) DO NOTHING`);
    const s = await getSettings(db);
    if (await migrateThreshold(db, s.highValueThreshold)) await saveSettings({ highValueThreshold: 0 }, db);
    const { rows: [u] } = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM users');
    if (u.n === 0) {
      const username = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
      const password = process.env.ADMIN_PASSWORD || 'admin';
      await db.query(`INSERT INTO users (username, name, role, password_hash, default_pw) VALUES ($1, 'Administrator', 'admin', $2, $3)`,
        [username, await bcrypt.hash(password, 10), password === 'admin']);
    }
  });
}
