'use client';
import { useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { fmtDate, MONTHS } from '@/lib/client';
import { periodRange, PERIODS, type PeriodKey } from '@/lib/receipts';

export interface Period { key: PeriodKey | 'all'; from: string; to: string }
export const ALL_TIME: Period = { key: 'all', from: '2000-01-01', to: '2999-12-31' };
export const initialPeriod = (key: Exclude<PeriodKey, 'custom'> = 'this_year'): Period => ({ key, ...periodRange(key) });

/** Period chips (This month … Last year, Custom dates) used by the Dashboard and Reports. */
export function PeriodPicker({ value, onChange, allTime }: { value: Period; onChange: (p: Period) => void; allTime?: boolean }) {
  const [custom, setCustom] = useState({ from: value.from, to: value.to });
  useEffect(() => { if (value.key === 'custom') setCustom({ from: value.from, to: value.to }); }, [value]);
  return (
    <div className="stack-sm">
      <div className="chips" role="radiogroup" aria-label="Period">
        {allTime && <button type="button" role="radio" aria-checked={value.key === 'all'} className={`chip${value.key === 'all' ? ' on' : ''}`} onClick={() => onChange(ALL_TIME)}>All time</button>}
        {PERIODS.map(([k, l]) => (
          <button key={k} type="button" role="radio" aria-checked={value.key === k} className={`chip${value.key === k ? ' on' : ''}`}
            onClick={() => onChange(k === 'custom' ? { key: 'custom', ...custom } : { key: k, ...periodRange(k) })}>{l}</button>
        ))}
      </div>
      {value.key === 'custom' ? (
        <div className="row wrap">
          <input className="input" type="date" value={custom.from} max={custom.to} style={{ width: 170 }} aria-label="From"
            onChange={(e) => { const c = { ...custom, from: e.target.value }; setCustom(c); if (c.from && c.to) onChange({ key: 'custom', ...c }); }} />
          <span className="muted">to</span>
          <input className="input" type="date" value={custom.to} min={custom.from} style={{ width: 170 }} aria-label="To"
            onChange={(e) => { const c = { ...custom, to: e.target.value }; setCustom(c); if (c.from && c.to) onChange({ key: 'custom', ...c }); }} />
        </div>
      ) : <div className="small muted">{value.key === 'all' ? 'Everything since the project started' : `${fmtDate(value.from)} – ${fmtDate(value.to)}`}</div>}
    </div>
  );
}

/** "Oct" for one year, "Oct 26" when the range covers more than one year. */
export const monthLabels = (months: string[]) => {
  const multi = new Set(months.map((m) => m.slice(0, 4))).size > 1;
  return months.map((m) => `${MONTHS[Number(m.slice(5, 7)) - 1]}${multi ? ` ${m.slice(2, 4)}` : ''}`);
};

/** The whole calendar month of a YYYY-MM key, as a custom period. */
export const monthPeriod = (m: string): Period => {
  const y = Number(m.slice(0, 4)), mo = Number(m.slice(5, 7));
  return { key: 'custom', from: `${m}-01`, to: new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10) };
};

/* The reporting period, kept in the address (?period=this_month or ?from=&to=) and remembered for this tab, so it stays the
   same moving Home → a detail page → Back, and survives a refresh. */
const PKEY = 'ec-period';
const periodFrom = (sp: URLSearchParams | null, fallback: Exclude<PeriodKey, 'custom'>): Period => {
  const ok = (d: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);
  // The period last chosen in this tab wins (so Back shows it too); the address is for refreshes and links opened in a new tab.
  try { const saved = JSON.parse(sessionStorage.getItem(PKEY) || 'null'); if (saved?.from && saved?.to) return saved.key && saved.key !== 'custom' && saved.key !== 'all' ? initialPeriod(saved.key) : saved; } catch { /* none */ }
  const k = sp?.get('period');
  if (k && k !== 'custom' && PERIODS.some(([x]) => x === k)) return initialPeriod(k as Exclude<PeriodKey, 'custom'>);
  const f = ok(sp?.get('from') ?? null), t = ok(sp?.get('to') ?? null);
  if (f && t) return { key: 'custom', from: f, to: t };
  return initialPeriod(fallback);
};
export const periodQuery = (p: Period) => (p.key === 'custom' || p.key === 'all' ? `from=${p.from}&to=${p.to}` : `period=${p.key}`);

export function usePeriod(fallback: Exclude<PeriodKey, 'custom'> = 'this_year'): [Period, (p: Period) => void] {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const [period, setP] = useState<Period>(() => periodFrom(typeof window === 'undefined' ? null : new URLSearchParams(window.location.search), fallback));
  useEffect(() => {
    const p = periodFrom(sp ? new URLSearchParams(sp.toString()) : null, fallback);
    setP(p);
    try { if (!sessionStorage.getItem(PKEY) && (sp?.get('period') || sp?.get('from'))) sessionStorage.setItem(PKEY, JSON.stringify(p)); } catch { /* private mode */ }
    // After Back the address can show an older period than the one remembered: bring it in line, so a refresh keeps it.
    const want = new URLSearchParams(periodQuery(p));
    const cur = new URLSearchParams(sp?.toString() ?? '');
    if ((sp?.get('period') || sp?.get('from')) && [...want].some(([k, v]) => cur.get(k) !== v)) {
      cur.delete('period'); cur.delete('from'); cur.delete('to');
      for (const [k, v] of want) cur.set(k, v);
      router.replace(`${path}?${cur}`, { scroll: false });
    }
  }, [sp, fallback, router, path]);
  const set = useCallback((p: Period) => {
    setP(p);
    try { sessionStorage.setItem(PKEY, JSON.stringify(p)); } catch { /* private mode */ }
    const q = new URLSearchParams(sp?.toString() ?? '');
    q.delete('period'); q.delete('from'); q.delete('to');
    for (const [k, v] of new URLSearchParams(periodQuery(p))) q.set(k, v);
    router.replace(`${path}?${q}`, { scroll: false });
  }, [sp, router, path]);
  return [period, set];
}
