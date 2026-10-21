import { route } from '@/lib/http';
import { telegramRecentChats } from '@/lib/notify';

export const GET = route(async () => telegramRecentChats(), { roles: ['admin'] });
