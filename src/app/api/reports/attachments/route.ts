import { route } from '@/lib/http';
import { reportAttachments } from '@/lib/reports';
import { readFilter } from '../filter';

export const GET = route(async ({ req, user }) => ({ attachments: await reportAttachments(user, readFilter(req)) }));
