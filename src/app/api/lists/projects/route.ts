import { z } from 'zod';
import { route, readJson } from '@/lib/http';
import { listProjects, saveProject } from '@/lib/lists';

export const ProjectBody = z.object({ name: z.string().trim().min(1).max(100), active: z.boolean().default(true) });
export const GET = route(async ({ req }) => ({ projects: await listProjects(new URL(req.url).searchParams.get('all') === '1') }));
export const POST = route(async ({ req }) => { await saveProject(await readJson(req, ProjectBody)); return { projects: await listProjects() }; }, { perm: ['settings.manage', 'category.manage', 'petty.manage'] });
