'use client';
import { useEffect } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Icon } from './ui';

/* In-app navigation history for this browser tab (sessionStorage), so Back returns to the page the user came from:
   More → All claims → Claim → Back → All claims → Back → More. After a refresh the list is still there; a direct link
   in a new tab has none, and Back then goes to the page's natural parent (`fallback`) instead of leaving the app. */
const KEY = 'ec-nav';
const read = (): string[] => { try { return JSON.parse(sessionStorage.getItem(KEY) || '[]'); } catch { return []; } };
const write = (v: string[]) => { try { sessionStorage.setItem(KEY, JSON.stringify(v.slice(-50))); } catch { /* private mode */ } };
const pathOf = (u: string) => u.split('?')[0];

/** Mounted once in the app shell: records each page as the user moves around. */
export function NavTracker() {
  const path = usePathname();
  const sp = useSearchParams();
  const here = `${path}${sp.toString() ? `?${sp}` : ''}`;
  useEffect(() => {
    const list = read();
    const last = list[list.length - 1];
    if (last && pathOf(last) === path) list[list.length - 1] = here; // same page, new filters
    else if (list.length >= 2 && pathOf(list[list.length - 2]) === path) list.pop(); // went back
    else list.push(here);
    write(list);
  }, [path, here]);
  return null;
}

/** "← Back" at the top-left of a secondary page. `mobileOnly`: pages that are in the desktop side menu only need it on phones. */
export function BackButton({ fallback, mobileOnly, label = 'Back' }: { fallback: string; mobileOnly?: boolean; label?: string }) {
  const router = useRouter();
  const go = () => {
    const list = read();
    // Only use the browser's Back when the previous page is one of ours (never leave the app).
    if (list.length >= 2) router.back();
    else router.push(fallback);
  };
  return (
    <button type="button" className={`back-btn${mobileOnly ? ' back-mobile' : ''}`} onClick={go} aria-label={label}>
      <Icon name="arrowLeft" size={18} /><span>{label}</span>
    </button>
  );
}

/** Parent page for a path, for Back after a refresh or direct link. */
export const parentOf = (path: string) =>
  path.startsWith('/summary/') ? '/' : path.startsWith('/claims/') ? '/claims' : path.startsWith('/advances/') ? '/advances'
  : path.startsWith('/projects/') ? '/projects' : path.startsWith('/petty-cash/') ? '/petty-cash' : '/more';
