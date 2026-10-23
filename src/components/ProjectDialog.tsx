'use client';
import { useEffect, useState } from 'react';
import { Modal, useApp } from './ui';
import { api } from '@/lib/client';
import type { Project, ProjectStatus } from '@/lib/types';

export const PROJECT_STATUS: Record<ProjectStatus, [string, string]> = { active: ['Active', 't-green'], on_hold: ['On hold', 't-amber'], closed: ['Closed', 't-gray'] };

/** Add or edit a project in the project master. */
export function ProjectDialog({ project, onClose, onSaved }: { project?: Project; onClose: () => void; onSaved: (id: string) => void }) {
  const { settings, toast } = useApp();
  const [f, setF] = useState({
    code: project?.code ?? '', name: project?.name ?? '', client: project?.client ?? '', managerId: project?.managerId ?? '',
    budget: project?.budget != null ? String(project.budget) : '', startDate: project?.startDate ?? '', endDate: project?.endDate ?? '',
    status: (project?.status ?? 'active') as ProjectStatus, description: project?.description ?? '',
  });
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ approvers: { id: string; name: string }[]; users: { id: string; name: string; active: boolean }[] }>('users')
      .then((r) => setPeople(r.users.length ? r.users.filter((u) => u.active) : r.approvers)).catch(() => {});
  }, []);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const save = async () => {
    if (!f.name.trim()) return setErr('Give the project a name.');
    setBusy(true); setErr('');
    try {
      const body = { ...f, managerId: f.managerId || null, budget: f.budget ? Number(f.budget) : null, startDate: f.startDate || null, endDate: f.endDate || null };
      const r = await api<{ id: string }>(project ? `projects/${project.id}` : 'projects', { method: project ? 'PUT' : 'POST', body });
      toast(project ? 'Project saved' : `Added ${f.name.trim()}`); onSaved(r.id);
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <Modal title={project ? `Edit ${project.name}` : 'New project'} onClose={onClose} wide
      footer={<><button className="btn" onClick={onClose}>Close</button><button className="btn primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <div className="stack">
        {err && <div className="alert error">{err}</div>}
        <div className="form-grid">
          <label className="field">Project code<input className="input" value={f.code} maxLength={20} onChange={(e) => set({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9._/-]/g, '') })} placeholder="e.g. MPT-2026" autoFocus={!project} /></label>
          <label className="field">Project name<input className="input" value={f.name} maxLength={100} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. MPT Project" /></label>
          <label className="field">Client<input className="input" value={f.client} maxLength={150} onChange={(e) => set({ client: e.target.value })} placeholder="e.g. Myanma Posts & Telecommunications" /></label>
          <label className="field">Project manager
            <select className="input" value={f.managerId} onChange={(e) => set({ managerId: e.target.value })}>
              <option value="">—</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              {f.managerId && !people.some((p) => p.id === f.managerId) && <option value={f.managerId}>{project?.managerName || 'Current manager'}</option>}
            </select>
          </label>
          <label className="field">Budget ({settings.currency})<input className="input num" inputMode="decimal" value={f.budget} onChange={(e) => set({ budget: e.target.value.replace(/[^\d.]/g, '') })} placeholder="No budget" /></label>
          <label className="field">Status
            <select className="input" value={f.status} onChange={(e) => set({ status: e.target.value as ProjectStatus })}>
              {Object.entries(PROJECT_STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          <label className="field">Start date<input className="input" type="date" value={f.startDate} max={f.endDate || undefined} onChange={(e) => set({ startDate: e.target.value })} /></label>
          <label className="field">End date<input className="input" type="date" value={f.endDate} min={f.startDate || undefined} onChange={(e) => set({ endDate: e.target.value })} /></label>
          <label className="field full">Description<textarea className="input" rows={3} value={f.description} maxLength={2000} onChange={(e) => set({ description: e.target.value })} placeholder="Scope, site, contract number…" /></label>
        </div>
        <div className="tiny muted">Only <b>Active</b> projects can be picked on new claims, advances and cash book lines. The project manager can open the project&apos;s page.</div>
      </div>
    </Modal>
  );
}

/** Spent against budget, with what is still waiting for approval. */
export function BudgetBar({ p, money, bare }: { p: Project; money: (n: number) => string; bare?: boolean }) {
  const pct = p.budget ? (p.spent / p.budget) * 100 : 0;
  return (
    <div>
      <div className="row between small"><span className="num" style={{ fontWeight: 600 }}>{bare ? '' : money(p.spent)}</span>{p.budget ? <span className="tiny muted">{Math.round(pct)}%{bare ? ' of budget' : ''}</span> : bare ? <span className="tiny muted">No budget set</span> : null}</div>
      {p.budget ? <div className={`meter${pct > 100 ? ' over' : ''}`}><div style={{ width: `${Math.min(100, pct)}%` }} /></div> : null}
      {p.pending > 0 && <div className="tiny muted">+ {money(p.pending)} waiting for approval</div>}
    </div>
  );
}
