import { route } from '@/lib/http';
import { dashboard } from '@/lib/reports';

export const GET = route(async ({ req, user }) => dashboard(user, Number(new URL(req.url).searchParams.get('year')) || new Date().getFullYear()));
