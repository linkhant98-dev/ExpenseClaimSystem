/* Phone push notifications without extra libraries: Apple (APNs, HTTP/2 + ES256 token) and Google (FCM HTTP v1 + service account).
   Keys come from Settings → Integrations or the environment: APNS_KEY (.p8 contents), APNS_KEY_ID, APNS_TEAM_ID, APNS_BUNDLE_ID;
   FCM_SERVICE_ACCOUNT (the service-account JSON). */
import { connect } from 'node:http2';
import { createSign, sign as edSign } from 'node:crypto';
import { q } from './db';
import { getConfig, type Config } from './config';

const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const pem = (s: string) => s.replace(/\\n/g, '\n');

export const apnsReady = (c: Config) => !!(c.APNS_KEY && c.APNS_KEY_ID && c.APNS_TEAM_ID && c.APNS_BUNDLE_ID);
export const fcmReady = (c: Config) => !!c.FCM_SERVICE_ACCOUNT;

/* ---------- Apple ---------- */
let apnsJwt: { token: string; at: number; kid: string } | null = null;
function apnsToken(c: Config) {
  // Apple accepts a token for up to an hour; refresh after 50 minutes or when the key changes.
  if (apnsJwt && apnsJwt.kid === c.APNS_KEY_ID && Date.now() - apnsJwt.at < 50 * 60e3) return apnsJwt.token;
  const head = b64u(JSON.stringify({ alg: 'ES256', kid: c.APNS_KEY_ID }));
  const body = b64u(JSON.stringify({ iss: c.APNS_TEAM_ID, iat: Math.floor(Date.now() / 1000) }));
  const sig = edSign('sha256', Buffer.from(`${head}.${body}`), { key: pem(c.APNS_KEY), dsaEncoding: 'ieee-p1363' });
  apnsJwt = { token: `${head}.${body}.${b64u(sig)}`, at: Date.now(), kid: c.APNS_KEY_ID };
  return apnsJwt.token;
}

function apnsSend(c: Config, host: string, token: string, payload: object): Promise<{ status: number; reason: string }> {
  return new Promise((resolve) => {
    const client = connect(`https://${host}`);
    const done = (r: { status: number; reason: string }) => { client.close(); resolve(r); };
    client.on('error', (e) => done({ status: 0, reason: String(e) }));
    client.setTimeout(10_000, () => done({ status: 0, reason: 'timeout' }));
    const req = client.request({
      ':method': 'POST', ':path': `/3/device/${token}`, authorization: `bearer ${apnsToken(c)}`,
      'apns-topic': c.APNS_BUNDLE_ID, 'apns-push-type': 'alert', 'apns-priority': '10', 'content-type': 'application/json',
    });
    let status = 0, data = '';
    req.on('response', (h) => { status = Number(h[':status']); });
    req.on('data', (c) => { data += c; });
    req.on('end', () => { let reason = ''; try { reason = JSON.parse(data || '{}').reason || ''; } catch { /* empty body */ } done({ status, reason }); });
    req.on('error', (e) => done({ status: 0, reason: String(e) }));
    req.end(JSON.stringify(payload));
  });
}

/** App Store and TestFlight builds use production APNs; builds run from Xcode use the sandbox. Try production, then sandbox. */
async function sendApple(c: Config, token: string, title: string, body: string, url: string) {
  const payload = { aps: { alert: { title, body }, sound: 'default' }, url };
  let r = await apnsSend(c, 'api.push.apple.com', token, payload);
  if (r.status === 400 && r.reason === 'BadDeviceToken') r = await apnsSend(c, 'api.sandbox.push.apple.com', token, payload);
  const dead = r.status === 410 || (r.status === 400 && (r.reason === 'BadDeviceToken' || r.reason === 'DeviceTokenNotForTopic'));
  return { ok: r.status === 200, dead, error: r.status === 200 ? '' : `${r.status} ${r.reason}` };
}

/* ---------- Google ---------- */
let fcmAuth: { token: string; exp: number; project: string; email: string } | null = null;
async function fcmAccess(c: Config) {
  const sa = JSON.parse(c.FCM_SERVICE_ACCOUNT) as { client_email: string; private_key: string; project_id: string };
  if (fcmAuth && fcmAuth.email === sa.client_email && Date.now() < fcmAuth.exp - 60e3) return fcmAuth;
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64u(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const s = createSign('RSA-SHA256'); s.update(`${head}.${claims}`);
  const jwt = `${head}.${claims}.${b64u(s.sign(pem(sa.private_key)))}`;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }), signal: AbortSignal.timeout(10_000),
  });
  const j = await r.json() as { access_token?: string; expires_in?: number; error_description?: string };
  if (!j.access_token) throw new Error(`FCM auth failed: ${j.error_description || r.status}`);
  fcmAuth = { token: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000, project: sa.project_id, email: sa.client_email };
  return fcmAuth;
}

async function sendGoogle(c: Config, token: string, title: string, body: string, url: string) {
  const a = await fcmAccess(c);
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${a.project}/messages:send`, {
    method: 'POST', headers: { authorization: `Bearer ${a.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ message: { token, notification: { title, body }, data: { url }, android: { priority: 'high', notification: { color: '#008B47', sound: 'default' } } } }),
    signal: AbortSignal.timeout(10_000),
  });
  if (r.ok) return { ok: true, dead: false, error: '' };
  const t = await r.text();
  return { ok: false, dead: r.status === 404 || t.includes('UNREGISTERED'), error: `${r.status} ${t.slice(0, 150)}` };
}

/** Sends to every phone of these people. Tokens Apple/Google say are gone are removed. */
export async function pushTo(userIds: string[], title: string, body: string, url: string) {
  const c = await getConfig();
  if (!userIds.length || (!apnsReady(c) && !fcmReady(c))) return;
  const tokens = await q<{ token: string; platform: string }>('SELECT token, platform FROM push_tokens WHERE user_id = ANY($1)', [userIds]);
  await Promise.allSettled(tokens.map(async (t) => {
    if (t.platform === 'ios' ? !apnsReady(c) : !fcmReady(c)) return;
    let r: { ok: boolean; dead: boolean; error: string };
    try { r = t.platform === 'ios' ? await sendApple(c, t.token, title, body, url) : await sendGoogle(c, t.token, title, body, url); }
    catch (e) { r = { ok: false, dead: false, error: String(e) }; }
    if (r.dead) await q('DELETE FROM push_tokens WHERE token = $1', [t.token]);
    await q('INSERT INTO notify_log (channel, target, subject, ok, error) VALUES ($1,$2,$3,$4,$5)',
      [`push-${t.platform}`, `${t.token.slice(0, 10)}…`, title.slice(0, 200), r.ok, r.error.slice(0, 500)]).catch(() => {});
  }));
}

export async function registerToken(userId: string, token: string, platform: 'ios' | 'android') {
  // A phone belongs to whoever signed in on it last.
  await q(`INSERT INTO push_tokens (token, user_id, platform) VALUES ($1,$2,$3)
           ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, last_seen = now()`, [token, userId, platform]);
}
export const unregisterToken = (userId: string, token: string) => q('DELETE FROM push_tokens WHERE token = $1 AND user_id = $2', [token, userId]);
