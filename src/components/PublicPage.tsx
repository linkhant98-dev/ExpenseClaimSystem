import Link from 'next/link';
import type { ReactNode } from 'react';

/** Layout for the pages anyone can open without signing in (privacy, support, account deletion). */
export function PublicPage({ eyebrow, title, updated, children }: { eyebrow: string; title: string; updated?: string; children: ReactNode }) {
  return (
    <div className="public">
      <header className="public-head">
        <Link href="/" aria-label="Expense Claims home"><img src="/sunfix-logo.png" className="logo" alt="Sunfix" /></Link>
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
