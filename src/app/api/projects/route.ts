import { route, readJson } from '@/lib/http';
import { ProjectSchema } from '@/lib/schemas';
import { projectList, saveProject } from '@/lib/projects';

export const GET = route(async ({ user }) => ({ projects: await projectList(user) }));
export const POST = route(async ({ req }) => ({ id: await saveProject(await readJson(req, ProjectSchema)) }), { perm: 'project.manage' });
