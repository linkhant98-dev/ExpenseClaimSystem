import Link from 'next/link';
import type { ReactNode } from 'react';
import { getSettings } from '@/lib/settings';
import { logoUrl } from '@/lib/theme';

/** Layout for the pages anyone can open without signing in (privacy, support, account deletion). */
export async function PublicPage({ eyebrow, title, updated, children }: { eyebrow: string; title: string; updated?: string; children: ReactNode }) {
  const s = await getSettings();
  return (
    <div className="public">
      <header className="public-head">
        <Link href="/" aria-label={`${s.appName} home`}><img src={logoUrl(s)} className="logo" alt={s.companyName} /></Link>
        <nav className="row small" style={{ gap: 16 }}>
          <Link href="/privacy">Privacy</Link><Link href="/support">Support</Link><Link href="/login">Sign in</Link>
        </nav>
      </header>
      <main className="public-body">
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        {updated && <div className="muted small">Last updated {updated}</div>}
        <div className="prose">{children}</div>
      </main>
    </div>
  );
}
