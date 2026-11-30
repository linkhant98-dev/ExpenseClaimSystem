'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { BudgetBar, PROJECT_STATUS, ProjectDialog } from '@/components/ProjectDialog';
import { Empty, Icon, Kpi, Loading, useApp, useLoad } from '@/components/ui';
import { api, fmtDate } from '@/lib/client';
import type { Project, ProjectStatus } from '@/lib/types';
import { BackButton } from '@/components/BackButton';

/** Project master: every project with its budget, spending and outstanding advances. */
export default function Projects() {
  const { money, can } = useApp();
  const router = useRouter();
  const mgr = can('project.manage');
  const { data, error, reload } = useLoad(() => api<{ projects: Project[] }>('projects'), []);
  const [status, setStatus] = useState<ProjectStatus | ''>('active');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);

  if (error) return <div className="page"><div className="alert error">{error}</div></div>;
  if (!data) return <Loading />;
  const list = data.projects.filter((p) => (!status || p.status === status) && (!q || `${p.code} ${p.name} ${p.client} ${p.managerName}`.toLowerCase().includes(q.toLowerCase())));
  const open = data.projects.filter((p) => p.status !== 'closed');
  const budget = open.reduce((s, p) => s + (p.budget ?? 0), 0), spent = open.reduce((s, p) => s + p.spent, 0);
  const counts = (k: ProjectStatus) => data.projects.filter((p) => p.status === k).length;

  return (
    <div className="page stack">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div className="page-title"><BackButton fallback="/more" mobileOnly /><h1>Projects</h1><div className="muted small">{mgr ? 'Project master: budgets, managers and what each project has spent' : 'Projects you manage'}</div></div>
        {mgr && <button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" /> New project</button>}
      </div>

      <div className="grid kpis">
        <Kpi label="Open projects" value={open.length} sub={`${counts('active')} active · ${counts('on_hold')} on hold`} />
        <Kpi label="Budget (open projects)" value={money(budget)} />
        <Kpi label="Spent (open projects)" value={money(spent)} sub={budget ? `${Math.round((spent / budget) * 100)}% of budget` : 'Approved and paid'} />
        <Kpi label="Advances outstanding" value={money(open.reduce((s, p) => s + p.advancesOut, 0))} sub="Disbursed, not settled yet" />
      </div>

      <div className="card">
        <div className="card-head" style={{ flexWrap: 'wrap', gap: 8 }}>
          <div className="seg">
            {([['active', 'Active'], ['on_hold', 'On hold'], ['closed', 'Closed'], ['', 'All']] as [ProjectStatus | '', string][]).map(([k, l]) =>
              <button key={k || 'all'} className={status === k ? 'on' : ''} onClick={() => setStatus(k)}>{l}</button>)}
          </div>
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search code, name, client, manager" style={{ maxWidth: 280, height: 36 }} aria-label="Search projects" />
        </div>
        {list.length === 0 ? <Empty icon="folder">{data.projects.length ? 'No projects match.' : mgr ? 'No projects yet. Add one with New project.' : 'You do not manage any project yet.'}</Empty> : (
          <>
            <div className="table-wrap hide-sm">
              <table className="table">
                <thead><tr><th>Project</th><th>Client</th><th>Manager</th><th>Period</th><th className="right">Budget</th><th style={{ minWidth: 170 }}>Spent</th><th className="right">Advances out</th></tr></thead>
                <tbody>
                  {list.map((p) => (
                    <tr key={p.id} className="click" onClick={() => router.push(`/projects/${p.id}`)}>
                      <td><div style={{ fontWeight: 600 }}>{p.name} <span className={`badge ${PROJECT_STATUS[p.status][1]}`}>{PROJECT_STATUS[p.status][0]}</span></div><div className="tiny muted num">{p.code || '—'}</div></td>
                      <td className="small">{p.client || '—'}</td>
                      <td className="small">{p.managerName || '—'}</td>
                      <td className="small nowrap">{p.startDate ? fmtDate(p.startDate) : '—'}{p.endDate ? ` – ${fmtDate(p.endDate)}` : ''}</td>
                      <td className="right num">{p.budget != null ? money(p.budget) : '—'}</td>
                      <td><BudgetBar p={p} money={money} /></td>
                      <td className="right num">{p.advancesOut ? money(p.advancesOut) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="show-sm">
              {list.map((p) => (
                <Link key={p.id} href={`/projects/${p.id}`} className="list-item" style={{ alignItems: 'stretch' }}>
                  <div className="grow stack-sm" style={{ gap: 4 }}>
                    <div className="row between"><span className="ellipsis" style={{ fontWeight: 600 }}>{p.name}</span><span className={`badge ${PROJECT_STATUS[p.status][1]}`}>{PROJECT_STATUS[p.status][0]}</span></div>
                    <div className="tiny muted ellipsis">{[p.code, p.client, p.managerName].filter(Boolean).join(' · ') || '—'}</div>
                    <BudgetBar p={p} money={money} />
                  </div>
                </Link>
              ))}
            </div>
          </>
        )}
      </div>
      {adding && <ProjectDialog onClose={() => setAdding(false)} onSaved={(id) => { setAdding(false); reload(); router.push(`/projects/${id}`); }} />}
    </div>
  );
}
