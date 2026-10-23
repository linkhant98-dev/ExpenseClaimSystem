const ok = (d: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);
/** ?from=&to= (default: all time). */
export function rangeOf(req: Request) {
  const sp = new URL(req.url).searchParams;
  return { from: ok(sp.get('from')) ?? '2000-01-01', to: ok(sp.get('to')) ?? '2999-12-31' };
}
