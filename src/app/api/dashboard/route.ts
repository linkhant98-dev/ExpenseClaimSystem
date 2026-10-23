import { route } from '@/lib/http';
import { dashboard } from '@/lib/reports';

/** ?from=YYYY-MM-DD&to=YYYY-MM-DD (or ?year=2026). Defaults to this year. */
export const GET = route(async ({ req, user }) => {
  const sp = new URL(req.url).searchParams;
  const ok = (d: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);
  const year = Number(sp.get('year')) || new Date().getFullYear();
  let from = ok(sp.get('from')) ?? `${year}-01-01`, to = ok(sp.get('to')) ?? `${year}-12-31`;
  if (from > to) [from, to] = [to, from];
  return dashboard(user, { from, to });
});
