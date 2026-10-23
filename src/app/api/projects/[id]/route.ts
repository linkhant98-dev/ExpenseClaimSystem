import { route, readJson } from '@/lib/http';
import { ProjectSchema } from '@/lib/schemas';
import { projectDetail, saveProject } from '@/lib/projects';
import { rangeOf } from './range';

type P = { id: string };
export const GET = route<P>(async ({ req, user, params }) => projectDetail(user, params.id, rangeOf(req)));
export const PUT = route<P>(async ({ req, params }) => ({ id: await saveProject(await readJson(req, ProjectSchema), params.id) }), { perm: 'project.manage' });
