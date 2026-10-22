import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { one } from '@/lib/db';
import { ready } from '@/lib/bootstrap';
import { getSettings } from '@/lib/settings';
import { LoginForm } from './LoginForm';
import { logoUrl } from '@/lib/theme';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  await ready();
  if (await currentUser()) redirect('/');
  const [settings, fresh] = await Promise.all([
    getSettings(),
    // Fresh install: only the first admin exists and still has the starting password.
    one<{ fresh: boolean }>(`SELECT count(*) = 1 AND bool_and(default_pw) AS fresh FROM users`),
  ]);
  return <LoginForm company={settings.companyName} appName={settings.appName} logo={logoUrl(settings)} firstRun={!!fresh?.fresh} />;
}
