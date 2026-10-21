import { route } from '@/lib/http';
import { report } from '@/lib/reports';
import { readFilter } from './filter';

export const GET = route(async ({ req, user }) => report(user, readFilter(req)));
