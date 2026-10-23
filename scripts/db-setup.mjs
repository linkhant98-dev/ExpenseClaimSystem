// Creates or updates the database: runs db/schema.sql and db/seed.sql in one transaction.
// Safe to run again after every update (tables are only added to, never dropped).
//   DATABASE_URL=postgresql://… npm run db:setup
//   Optional: ADMIN_USERNAME / ADMIN_PASSWORD for the first admin (default admin / admin).
import { readFileSync } from 'node:fs';
import pg from 'pg';
import bcrypt from 'bcryptjs';

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!url) { console.error('Set DATABASE_URL (Vercel → Storage → your Neon database → .env.local tab → DATABASE_URL).'); process.exit(1); }

const client = new pg.Client({ connectionString: url });
try { await client.connect(); } catch (e) {
  console.error(`Could not connect to the database: ${e.message}`);
  process.exit(1);
}
try {
  await client.query('BEGIN');
  await client.query('SELECT pg_advisory_xact_lock(825001)'); // same lock as the app, so a running app never races this
  await client.query(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const { rows: [u] } = await client.query('SELECT count(*)::int AS n FROM users');
  if (u.n === 0 && (process.env.ADMIN_USERNAME || process.env.ADMIN_PASSWORD)) {
    const username = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase(), password = process.env.ADMIN_PASSWORD || 'admin';
    await client.query(`INSERT INTO users (username, name, role, password_hash, default_pw) VALUES ($1, 'Administrator', 'admin', $2, $3)`,
      [username, await bcrypt.hash(password, 10), password === 'admin']);
    console.log(`Created admin "${username}".`);
  }
  await client.query(readFileSync(new URL('../db/seed.sql', import.meta.url), 'utf8'));
  await client.query('COMMIT');
  const { rows } = await client.query(`SELECT (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public')::int AS tables,
                                              (SELECT count(*) FROM users)::int AS users, (SELECT count(*) FROM claims)::int AS claims`);
  console.log(`Database ready: ${rows[0].tables} tables, ${rows[0].users} user(s), ${rows[0].claims} claim(s).`);
} catch (e) {
  await client.query('ROLLBACK').catch(() => {});
  console.error('Setup failed:', e.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
