import { route } from '@/lib/http';
import { q } from '@/lib/db';

export const GET = route(async () => ({ log: await q('SELECT * FROM notify_log ORDER BY at DESC LIMIT 100') }), { perm: 'settings.manage' });
