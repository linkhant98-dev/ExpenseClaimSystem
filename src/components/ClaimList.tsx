'use client';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Empty, Icon, Loading, StatusBadge, useApp, useLoad } from './ui';
import { api, fmtDate } from '@/lib/client';
import type { Claim } from '@/lib/types';
import { BackButton } from './BackButton';

const FILTERS = [['', 'All'], ['draft', 'Draft'], ['submitted', 'Pending'], ['approved', 'Approved'], ['paid', 'Paid'], ['rejected', 'Rejected'], ['cancelled', 'Cancelled']];
const ADVANCE_FILTERS = [['', 'All'], ['draft', 'Draft'], ['submitted', 'Pending'], ['approved', 'To disburse'], ['paid', 'Outstanding'], ['settled', 'Settled'], ['rejected', 'Rejected'], ['cancelled', 'Cancelled']];

/** Who a submitted claim is waiting for now: "Kyaw Zin · level 1 of 3". */
export const waitingLabel = (c: Claim) => {
  if (c.status !== 'submitted') return '';
  const who = c.stages[c.stage]?.label || c.approverName || c.approverRoleName || 'Approval team';
  return `Waiting for ${who}${c.stages.length > 1 ? ` · level ${c.stage + 1} of ${c.stages.length}` : ''}`;
};

export function ClaimList({ scope, title, subtitle, kind, head }: { scope: 'mine' | 'all' | 'approvals' | 'waiting'; title: string; subtitle: string; kind?: 'claim' | 'advance'; head?: ReactNode }) {
  const { money, can } = useApp();
  const adv = kind === 'advance';
  const router = useRouter();
  const sp = useSearchParams();
  const path = usePathname();
  const [status, setStatusState] = useState(sp.get('status') || '');
  const [search, setSearch] = useState(sp.get('q') || '');
  const [query, setQueryState] = useState(sp.get('q') || '');
  // Filters live in the address too, so Back from a claim returns to the same filtered list.
  const keep = (k: string, v: string) => { const q = new URLSearchParams(sp.toString()); if (v) q.set(k, v); else q.delete(k); router.replace(`${path}${q.toString() ? `?${q}` : ''}`, { scroll: false }); };
  const setStatus = (v: string) => { setStatusState(v); keep('status', v); };
  const setQuery = (v: string) => { setQueryState(v); if (v !== (sp.get('q') || '')) keep('q', v); };
  const { data, error } = useLoad(() => api<{ claims: Claim[] }>(`claims?scope=${scope}&kind=${kind ?? ''}&status=${scope === 'approvals' || scope === 'waiting' ? '' : status}&q=${encodeURIComponent(query)}`), [scope, kind, status, query]);
  const claims = data?.claims;
  const total = claims?.reduce((s, c) => s + c.total, 0) ?? 0;

  return (
    <div className="page stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div className="page-title">{(scope === 'all' || adv) && <BackButton fallback="/more" mobileOnly />}<h1>{title}</h1><div className="muted small">{subtitle}</div></div>
        {scope === 'mine' && !adv && <Link href="/claims/new" className="btn primary hide-sm"><Icon name="plus" /> New claim</Link>}
        {adv && can('advance.request') && <Link href="/advances/new" className="btn primary"><Icon name="plus" /> Request advance</Link>}
      </div>
      {head}
      <div className="row wrap">
        {scope !== 'approvals' && scope !== 'waiting' && (
          <div className="seg">{(adv ? ADVANCE_FILTERS : FILTERS).map(([k, l]) => <button key={k} className={status === k ? 'on' : ''} onClick={() => setStatus(k)}>{l}</button>)}</div>
        )}
        <form className="row grow" style={{ minWidth: 200 }} onSubmit={(e) => { e.preventDefault(); setQuery(search.trim()); }}>
          <input className="input" placeholder="Search claim no, title, name" value={search} onChange={(e) => setSearch(e.target.value)} onBlur={() => setQuery(search.trim())} />
        </form>
      </div>
      {error && <div className="alert error">{error}</div>}
      <div className="card">
        {!claims ? <Loading /> : claims.length === 0 ? (
          <Empty icon={scope === 'approvals' ? 'check' : 'receipt'}>{scope === 'approvals' ? 'Nothing waiting for your approval.' : scope === 'waiting' ? 'None of your claims or advances is waiting for approval.' : adv ? 'No cash advances found.' : 'No claims found.'}</Empty>
        ) : (
          <>
            <div className="table-wrap hide-sm">
              <table className="table">
                <thead><tr><th>Claim</th><th>Title</th>{scope !== 'mine' && <th>Employee</th>}<th>Date</th><th>Status</th><th className="right">Amount</th></tr></thead>
                <tbody>
                  {claims.map((c) => (
                    <tr key={c.id} className="click" onClick={() => router.push(`/claims/${c.id}`)}>
                      <td className="num" style={{ fontWeight: 600 }}>{c.claimNo}</td>
                      <td><div style={{ fontWeight: 550 }}>{c.kind === 'advance' && !adv && <span className="badge t-amber" style={{ marginRight: 6 }}>Advance</span>}{c.source === 'cashbook' && <span className="badge t-green" style={{ marginRight: 6 }}>Cash book</span>}{c.title}</div><div className="tiny muted">{c.projectName ? `${c.projectCode || c.projectName} · ` : ''}{c.advanceNo ? `Settles ${c.advanceNo} · ` : ''}{c.kind === 'advance' ? (c.neededBy ? `Needed by ${fmtDate(c.neededBy)}` : 'Cash advance') : `${c.itemCount} item(s)`}{c.attachmentCount ? ` · ${c.attachmentCount} file(s)` : ''}{c.status === 'submitted' ? ` · ${waitingLabel(c)}` : ''}</div></td>
                      {scope !== 'mine' && <td>{c.userName}<div className="tiny muted">{c.department}</div></td>}
                      <td className="small">{fmtDate(c.submittedAt || c.createdAt)}</td>
                      <td><StatusBadge status={c.status} kind={c.kind} /></td>
                      <td className="right num" style={{ fontWeight: 650 }}>{money(c.total)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><td colSpan={scope !== 'mine' ? 5 : 4}>{claims.length} claim(s)</td><td className="right num">{money(total)}</td></tr></tfoot>
              </table>
            </div>
            <div className="show-sm">
              {claims.map((c) => (
                <Link key={c.id} href={`/claims/${c.id}`} className="list-item">
                  <div className="grow">
                    <div className="ellipsis" style={{ fontWeight: 600 }}>{c.kind === 'advance' && !adv && <span className="badge t-amber" style={{ marginRight: 6 }}>Advance</span>}{c.source === 'cashbook' && <span className="badge t-green" style={{ marginRight: 6 }}>Cash book</span>}{c.title}</div>
                    <div className="tiny muted ellipsis">{c.claimNo}{c.projectName ? ` · ${c.projectCode || c.projectName}` : ''}{scope !== 'mine' && scope !== 'waiting' ? ` · ${c.userName}` : ''} · {fmtDate(c.submittedAt || c.createdAt)}</div>
                    {c.status === 'submitted' && <div className="tiny ellipsis" style={{ color: 'var(--amber)' }}>{waitingLabel(c)}</div>}
                  </div>
                  <div className="right"><div className="num" style={{ fontWeight: 650 }}>{money(c.total)}</div><StatusBadge status={c.status} kind={c.kind} /></div>
                </Link>
              ))}
              <div className="list-item small"><span className="grow muted">{claims.length} claim(s)</span><b className="num">{money(total)}</b></div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
