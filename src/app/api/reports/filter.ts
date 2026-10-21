import type { Basis, ReportFilter } from '@/lib/reports';

export function readFilter(req: Request): ReportFilter {
  const sp = new URL(req.url).searchParams;
  const basis = (['spent', 'paid', 'pending', 'all'].includes(sp.get('basis') || '') ? sp.get('basis') : 'spent') as Basis;
  const month = Number(sp.get('month'));
  return {
    year: Number(sp.get('year')) || new Date().getFullYear(), month: month >= 1 && month <= 12 ? month : undefined, basis,
    userId: sp.get('userId') || undefined, categoryId: sp.get('categoryId') || undefined,
  };
}
