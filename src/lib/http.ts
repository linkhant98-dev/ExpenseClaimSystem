import { ZodError, type ZodType } from 'zod';
import { ready } from './bootstrap';
import { currentUser } from './auth';
import type { PublicUser, Role } from './types';

/** An error the screens show: `code` is a short key, `message` is for people. */
export class HttpError extends Error {
  constructor(public status: number, public code: string, message?: string) { super(message || code); }
}

interface Options { auth?: 'none' | 'user'; roles?: Role[] }
interface Ctx<P> { req: Request; user: PublicUser; params: P }
type RouteCtx = { params: Promise<Record<string, string>> };

/** Wraps a route handler: database ready, sign-in and role checks, same-origin check, JSON errors. */
export function route<P = Record<string, string>>(handler: (ctx: Ctx<P>) => Promise<unknown>, opts: Options = {}) {
  return async (req: Request, rc?: RouteCtx): Promise<Response> => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') checkOrigin(req);
      await ready();
      const user = opts.auth === 'none' ? null : await currentUser();
      if (opts.auth !== 'none') {
        if (!user) throw new HttpError(401, 'unauthorized', 'Please sign in again.');
        if (opts.roles && !opts.roles.includes(user.role)) throw new HttpError(403, 'forbidden', 'You do not have permission for this.');
      }
      const params = (rc?.params ? await rc.params : {}) as P;
      const out = await handler({ req, user: user as PublicUser, params });
      if (out instanceof Response) return out;
      return Response.json(out ?? { ok: true });
    } catch (e) {
      if (e instanceof HttpError) return Response.json({ error: e.code, message: e.message }, { status: e.status });
      if (e instanceof ZodError) return Response.json({ error: 'invalid', message: e.issues.map((i) => `${i.path.join('.') || 'value'}: ${i.message}`).join('; ') }, { status: 400 });
      const pg = e as { code?: string; constraint?: string };
      if (pg.code === '23505') return Response.json({ error: 'duplicate', message: 'That name is already used.' }, { status: 409 });
      console.error('[api]', req.method, new URL(req.url).pathname, e);
      return Response.json({ error: 'server_error', message: 'Something went wrong. Please try again.' }, { status: 500 });
    }
  };
}

function checkOrigin(req: Request) {
  const origin = req.headers.get('origin');
  if (!origin || origin === 'capacitor://localhost' || origin === 'http://localhost') return;
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  let originHost = '';
  try { originHost = new URL(origin).host; } catch { /* malformed */ }
  if (!host || originHost !== host) throw new HttpError(403, 'bad_origin', 'Request blocked.');
}

export async function readJson<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let data: unknown;
  try { data = await req.json(); } catch { throw new HttpError(400, 'bad_json', 'Bad request.'); }
  return schema.parse(data);
}

export const isManager = (u: PublicUser) => u.role === 'admin' || u.role === 'finance';
