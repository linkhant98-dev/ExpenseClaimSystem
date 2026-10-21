import { route } from '@/lib/http';
import { getSettings } from '@/lib/settings';

export const GET = route(async ({ user }) => ({ user, settings: await getSettings() }));
