import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { getSettings } from '@/lib/settings';
import { one } from '@/lib/db';
import { Shell } from '@/components/Shell';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect('/login');
  const [settings, fund, proj] = await Promise.all([
    getSettings(),
    one<{ n: number }>('SELECT count(*)::int AS n FROM petty_funds WHERE custodian_id = $1 AND active', [user.id]),
    one<{ n: number }>('SELECT count(*)::int AS n FROM projects WHERE manager_id = $1', [user.id]),
  ]);
  return <Shell user={user} settings={settings} flags={{ custodian: (fund?.n ?? 0) > 0, projectManager: (proj?.n ?? 0) > 0 }}>{children}</Shell>;
}
