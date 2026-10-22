import type { Metadata } from 'next';
import Link from 'next/link';
import { PublicPage } from '@/components/PublicPage';
import { getSettings } from '@/lib/settings';
import { ready } from '@/lib/bootstrap';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Privacy Policy · Expense Claims' };

export default async function Privacy() {
  await ready();
  const s = await getSettings();
  const co = s.companyName || 'Sunfix';
  const contact = s.supportEmail ? <a href={`mailto:${s.supportEmail}`}>{s.supportEmail}</a> : 'your company administrator';
  return (
    <PublicPage eyebrow="Legal" title="Privacy Policy" updated="22 October 2026">
      <p>This policy explains how the <b>{co} Expense Claims</b> app (web, iPhone and Android) handles personal information. The app is an internal business tool: {co} creates accounts for its staff so they can claim work expenses, approve claims and manage petty cash.</p>

      <h2>Who is responsible</h2>
      <p>{co} is responsible for the information in this app. Questions or requests: {contact}.</p>

      <h2>What we collect</h2>
      <ul>
        <li><b>Account details</b>: your name, username, work email, department, role and, if you connect it, your Telegram chat ID.</li>
        <li><b>Expense information</b>: claim titles, expense items, amounts, dates, categories, approval comments and payment details (method and reference).</li>
        <li><b>Receipts</b>: photos, screenshots and PDF files you attach. The app uses the camera and photo library <i>only</i> when you choose to take or attach a receipt.</li>
        <li><b>Phone notification token</b>: if you allow notifications on iPhone or Android, a token that lets us send you alerts about your claims.</li>
        <li><b>Security records</b>: sign-in time, failed sign-in attempts and a history of actions on each claim (who submitted, approved, rejected or paid it).</li>
      </ul>
      <p>We do <b>not</b> collect your location, contacts or browsing history, and we do not use advertising or tracking. If you turn on Face ID / fingerprint unlock, the check happens on your phone; we never receive your face or fingerprint data.</p>

      <h2>How we use it</h2>
      <p>Only to run the expense process: creating and approving claims, paying them, keeping the petty cash ledger, producing reports for finance, and sending you alerts by phone notification, email or Telegram. We do not sell or share your information for marketing.</p>

      <h2>Who can see it</h2>
      <p>Your claims are visible to you, to the approvers of your claims, and to finance and administrators according to the permissions of their role. Drafts stay private until you submit them.</p>
      <p>We use these service providers to run the app: Vercel (hosting), Neon (database), and, when enabled, Apple Push Notification service, Google Firebase Cloud Messaging, Telegram and an email provider (Resend or the company&apos;s mail server) to deliver alerts. They process data only to provide their service.</p>

      <h2>How long we keep it</h2>
      <p>Expense claims, receipts and payment records are financial records that {co} must keep for the period required by accounting and tax law. Account details are kept while you have an account.</p>

      <h2>Deleting your account</h2>
      <p>You can delete your account at any time in the app: <b>Profile → Delete my account</b>. Your personal details and sign-in are erased immediately and your phone stops receiving notifications. Submitted and paid claims are kept as accounting records, as explained above. See <Link href="/account-deletion">Account deletion</Link> for details.</p>

      <h2>Your rights</h2>
      <p>You can see and correct your details in <b>Profile</b>, and you can ask {contact} for a copy of your information or to correct or delete it, subject to the record-keeping rules above.</p>

      <h2>Security</h2>
      <p>All traffic is encrypted (HTTPS). Passwords are stored only as secure hashes, accounts lock after repeated wrong passwords, and access is controlled by roles and permissions.</p>

      <h2>Changes</h2>
      <p>We will update this page if the way we handle information changes, and show the new date at the top.</p>
    </PublicPage>
  );
}
