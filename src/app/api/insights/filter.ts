import type { InsightFilter } from '@/lib/insights';

const date = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
/** ?from=&to=&department=&projectId=&group= (default: this year). */
export function readInsightFilter(req: Request): InsightFilter {
  const sp = new URL(req.url).searchParams;
  const y = new Date().getFullYear();
  let from = date(sp.get('from')) ?? `${y}-01-01`, to = date(sp.get('to')) ?? `${y}-12-31`;
  if (from > to) [from, to] = [to, from];
  return { from, to, department: sp.get('department') || undefined, projectId: sp.get('projectId') || undefined, group: sp.get('group') || undefined };
}
