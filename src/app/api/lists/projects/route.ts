import { route } from '@/lib/http';
import { listProjects } from '@/lib/projects';

/** Projects to pick on a claim, advance or cash book line (?all=1 includes on-hold and closed ones). */
export const GET = route(async ({ req }) => ({
  projects: (await listProjects(new URL(req.url).searchParams.get('all') === '1'))
    .map((p) => ({ id: p.id, code: p.code, name: p.name, client: p.client, status: p.status, active: p.active })),
}));
