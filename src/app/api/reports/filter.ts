import type { Basis, ReportFilter } from '@/lib/reports';

export function readFilter(req: Request): ReportFilter {
  const sp = new URL(req.url).searchParams;
  const basis = (['spent', 'paid', 'pending', 'all'].includes(sp.get('basis') || '') ? sp.get('basis') : 'spent') as Basis;
  const month = Number(sp.get('month'));
  // A from/to date range (YYYY-MM-DD) takes the place of year/month.
  const date = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(sp.get(k) || '') ? sp.get(k)! : undefined);
  let from = date('from'), to = date('to');
  if (from && to && from > to) [from, to] = [to, from];
  return {
    from, to,
    year: Number(sp.get('year')) || new Date().getFullYear(), month: month >= 1 && month <= 12 ? month : undefined, basis,
    userId: sp.get('userId') || undefined, categoryId: sp.get('categoryId') || undefined,
    projectId: sp.get('projectId') || undefined,
  };
}
