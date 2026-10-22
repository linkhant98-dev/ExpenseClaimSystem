import type { Metadata, Viewport } from 'next';
import { getSettings } from '@/lib/settings';
import { ready } from '@/lib/bootstrap';
import { themeCss } from '@/lib/theme';
import { defaultSettings } from '@/lib/settings';
import './globals.css';
import { THEME_SCRIPT } from '@/components/ThemeToggle';

// Branding (colour, name, logo) comes from the database, so pages are never frozen at build time.
export const dynamic = 'force-dynamic';

/** Branding from Settings; the defaults if the database is not reachable yet (first deploy). */
async function branding() {
  try { await ready(); return await getSettings(); } catch { return defaultSettings(); }
}

export async function generateMetadata(): Promise<Metadata> {
  const s = await branding();
  return {
    title: { default: s.appName, template: `%s · ${s.appName}` },
    description: `${s.companyName} expense claims, approvals and petty cash`,
    manifest: '/manifest.webmanifest',
    appleWebApp: { capable: true, title: s.appName, statusBarStyle: 'default' },
    icons: { icon: '/icon.svg', apple: '/icon-192.png' },
  };
}

export const viewport: Viewport = {
  width: 'device-width', initialScale: 1, viewportFit: 'cover',
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#ffffff' }, { media: '(prefers-color-scheme: dark)', color: '#08150f' }],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const css = themeCss((await branding()).primaryColor);
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;500;600;700;800&display=swap" />
        {css && <style id="brand-theme" dangerouslySetInnerHTML={{ __html: css }} />}
      </head>
      <body>{children}</body>
    </html>
  );
}
