// Loads the built-in demo data (the same as Settings → Demo data → Load) into a running local copy.
// Usage: start the app (npm run dev), then: node scripts/seed-demo.mjs http://localhost:3000 [admin-password]
// Demo people sign in with password demo123. Reset or remove it any time in Settings → Demo data.
const BASE = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '');
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) { console.error('This script is for a local copy (http://localhost:PORT). On the live site use Settings → Demo data.'); process.exit(1); }
const password = process.argv[3] || 'admin';
const login = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE }, body: JSON.stringify({ username: 'admin', password }) });
if (!login.ok) { console.error(`Sign-in as admin failed (${login.status}). Pass the admin password as the second argument.`); process.exit(1); }
const cookie = login.headers.get('set-cookie').split(';')[0];
const r = await fetch(`${BASE}/api/demo`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, cookie }, body: JSON.stringify({ action: 'load' }) });
const j = await r.json();
console.log(r.ok ? `Demo data loaded: ${j.people} people, ${j.claims} claims. Sign in as khin, thandar, nilar, kyaw, hla, su, aye, zaw… with ${j.password}.` : `Failed: ${j.message}`);
