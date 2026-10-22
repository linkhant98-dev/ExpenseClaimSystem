import type { MetadataRoute } from 'next';
import { getSettings, defaultSettings } from '@/lib/settings';
import { ready } from '@/lib/bootstrap';

export const dynamic = 'force-dynamic';

/** Install-to-home-screen details follow the app name and colour in Settings. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  let s = defaultSettings();
  try { await ready(); s = await getSettings(); } catch { /* database not ready: defaults */ }
  return {
    name: `${s.appName}`, short_name: s.appName.length > 12 ? 'Expenses' : s.appName,
    description: `${s.companyName} expense claims, approvals and petty cash`,
    start_url: '/', display: 'standalone', background_color: '#ffffff', theme_color: s.primaryColor,
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
