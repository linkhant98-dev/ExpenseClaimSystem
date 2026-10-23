'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';

export interface Cat { id: string; name: string; group: string }
export interface Proj { id: string; name: string; code?: string; client?: string; active?: boolean }
export const projLabel = (p: Pick<Proj, 'name' | 'code'>) => (p.code ? `${p.code} · ${p.name}` : p.name);

/** Expense categories and projects, loaded once per screen. */
export function useLists() {
  const [cats, setCats] = useState<Cat[]>([]);
  const [projects, setProjects] = useState<Proj[]>([]);
  useEffect(() => {
    api<{ categories: Cat[] }>('categories').then((r) => setCats(r.categories)).catch(() => {});
    api<{ projects: Proj[] }>('lists/projects').then((r) => setProjects(r.projects.filter((p) => p.active !== false))).catch(() => {});
  }, []);
  return { cats, projects };
}

/** Categories under their group (Office Accessories › Office Supply, …), like the cash book's "Categories of expense". */
export function CategorySelect({ cats, value, onChange, placeholder = 'Category…' }: { cats: Cat[]; value: string; onChange: (id: string) => void; placeholder?: string }) {
  const groups = [...new Set(cats.map((c) => c.group || 'Other'))];
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Category">
      <option value="">{placeholder}</option>
      {groups.map((g) => {
        const list = cats.filter((c) => (c.group || 'Other') === g);
        // A group with one category of the same name needs no heading.
        if (list.length === 1 && list[0].name === g) return <option key={g} value={list[0].id}>{g}</option>;
        return <optgroup key={g} label={g}>{list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>;
      })}
    </select>
  );
}

/** Open projects; a project already picked stays listed (by `current` name) even if it has closed since. */
export function ProjectSelect({ projects, value, onChange, current, empty = 'No project' }: { projects: Proj[]; value: string; onChange: (id: string) => void; current?: string; empty?: string }) {
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Project">
      <option value="">{empty}</option>
      {projects.map((p) => <option key={p.id} value={p.id}>{projLabel(p)}</option>)}
      {value && !projects.some((p) => p.id === value) && <option value={value}>{current || 'Current project'}</option>}
    </select>
  );
}
