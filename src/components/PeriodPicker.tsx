'use client';
import { useEffect, useState } from 'react';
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
