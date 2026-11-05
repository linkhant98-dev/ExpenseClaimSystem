import { route } from '@/lib/http';
import { insights } from '@/lib/insights';
import { readInsightFilter } from './filter';

export const GET = route(async ({ req, user }) => insights(user, readInsightFilter(req)));
