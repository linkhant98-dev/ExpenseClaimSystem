import { route, readJson } from '@/lib/http';
import { listProjects, saveProject } from '@/lib/lists';
import { ProjectBody } from '../route';

export const PUT = route<{ id: string }>(async ({ req, params }) => { await saveProject(await readJson(req, ProjectBody), params.id); return { projects: await listProjects() }; }, { perm: ['settings.manage', 'category.manage', 'petty.manage'] });
