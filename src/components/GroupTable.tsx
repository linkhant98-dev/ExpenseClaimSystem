'use client';
import { useState } from 'react';

export interface GroupTotal { name: string; total: number; count?: number; pct: number; categories: { name: string; total: number }[] }

/** "Categories of expense": each group's total and % mark, opened to show its categories. */
export function GroupTable({ groups, money, title = 'Categories of expense' }: { groups: GroupTotal[]; money: (n: number) => string; title?: string }) {
  const [open, setOpen] = useState<string>('');
  const total = groups.reduce((t, g) => t + g.total, 0);
  return (
    <div className="card">
      <div className="card-head"><h2>{title}</h2><span className="num" style={{ fontWeight: 700 }}>{money(total)}</span></div>
      {groups.length === 0 ? <div className="card-pad muted small">Nothing yet.</div> : (
        <table className="table">
          <thead><tr><th>Catagories</th><th className="right">Expense</th><th className="right">% Mark</th></tr></thead>
          <tbody>{groups.map((g) => {
            const many = g.categories.length > 1 || g.categories[0]?.name !== g.name;
            return [
              <tr key={g.name} className={many ? 'click' : ''} onClick={() => many && setOpen(open === g.name ? '' : g.name)}>
                <td><span style={{ fontWeight: 600 }}>{g.name}</span>{many && <span className="tiny muted"> {open === g.name ? '▾' : '▸'} {g.categories.length}</span>}
                  <div className="meter" style={{ marginTop: 4 }}><div style={{ width: `${g.pct * 100}%` }} /></div></td>
                <td className="right num">{money(g.total)}</td><td className="right num">{(g.pct * 100).toFixed(1)}%</td>
              </tr>,
              ...(open === g.name ? g.categories.map((c) => <tr key={`${g.name}/${c.name}`}><td className="small muted" style={{ paddingLeft: 28 }}>{c.name}</td><td className="right num small">{money(c.total)}</td><td className="right num tiny muted">{g.total ? ((c.total / g.total) * 100).toFixed(0) : 0}%</td></tr>) : []),
            ];
          })}</tbody>
          <tfoot><tr><td style={{ fontWeight: 700 }}>Total</td><td className="right num" style={{ fontWeight: 700 }}>{money(total)}</td><td className="right num" style={{ fontWeight: 700 }}>100%</td></tr></tfoot>
        </table>
      )}
    </div>
  );
}

