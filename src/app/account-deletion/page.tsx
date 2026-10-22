import type { Metadata } from 'next';
import Link from 'next/link';
import { PublicPage } from '@/components/PublicPage';
import { getSettings } from '@/lib/settings';
import { ready } from '@/lib/bootstrap';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Delete your account · Expense Claims' };

/** Public page Google Play asks for: how to delete an account, also without the app. */
export default async function AccountDeletion() {
  await ready();
  const s = await getSettings();
  const co = s.companyName || 'Sunfix';
  return (
    <PublicPage eyebrow="Your account" title="Delete your account">
      <h2>In the app (iPhone, Android or web)</h2>
      <ol>
        <li>Sign in and open <b>Profile</b>.</li>
        <li>Scroll to <b>Delete my account</b> and tap <b>Delete my account</b>.</li>
        <li>Type <b>DELETE</b>, enter your password and confirm.</li>
      </ol>
      <p>Your account is deleted straight away and you are signed out on every device.</p>
      <h2>Without the app</h2>
      <p>{s.supportEmail ? <>Email <a href={`mailto:${s.supportEmail}?subject=Delete%20my%20Expense%20Claims%20account`}>{s.supportEmail}</a> from your work email with the subject “Delete my Expense Claims account”.</> : 'Ask your company administrator.'} We complete requests within 7 days.</p>
      <h2>What is deleted and what is kept</h2>
      <ul>
        <li><b>Deleted:</b> your name, username, email, department, Telegram link, phone notification tokens, sign-in and password, your unsubmitted drafts. Claims still waiting for approval are cancelled.</li>
        <li><b>Kept:</b> submitted, approved and paid claims, their receipts and the petty cash ledger. These are financial records {co} must keep for the period required by accounting and tax law; they are no longer linked to a profile with your contact details.</li>
      </ul>
      <p><Link href="/privacy">Privacy Policy</Link></p>
    </PublicPage>
  );
}
