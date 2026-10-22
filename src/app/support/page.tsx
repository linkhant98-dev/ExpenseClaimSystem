import type { Metadata } from 'next';
import Link from 'next/link';
import { PublicPage } from '@/components/PublicPage';
import { getSettings } from '@/lib/settings';
import { ready } from '@/lib/bootstrap';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Support · Expense Claims' };

export default async function Support() {
  await ready();
  const s = await getSettings();
  return (
    <PublicPage eyebrow="Help" title="Support">
      <p>The <b>{s.companyName || 'Sunfix'} Expense Claims</b> app lets staff claim work expenses with receipt photos, approvers approve them, and finance pay them from petty cash or by bank transfer.</p>
      <h2>Contact</h2>
      <p>{s.supportEmail ? <>Email <a href={`mailto:${s.supportEmail}`}>{s.supportEmail}</a>. We reply within one working day.</> : 'Contact your company administrator or the finance team.'}</p>
      <h2>Common questions</h2>
      <p><b>I forgot my password.</b> Ask your administrator to reset it in Settings → People, then change it in Profile.</p>
      <p><b>How do I add a receipt?</b> Open a claim and tap <b>Take photo</b> or <b>Choose files</b>. Photos, screenshots and PDFs up to 4 MB are accepted.</p>
      <p><b>I am not getting notifications.</b> On your phone, allow notifications for Expense Claims in Settings, and check that <b>Phone notifications</b> is on in Profile.</p>
      <p><b>How do I delete my account?</b> See <Link href="/account-deletion">Account deletion</Link>.</p>
      <p><Link href="/privacy">Privacy Policy</Link></p>
    </PublicPage>
  );
}
