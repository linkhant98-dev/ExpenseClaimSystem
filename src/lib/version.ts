/* The version shown in the app (set at build time in next.config.ts from package.json and the git commit). */
export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || '0.0.0';
export const BUILD = process.env.NEXT_PUBLIC_BUILD || 'dev';
export const BUILD_DATE = process.env.NEXT_PUBLIC_BUILD_DATE || '';

/** The iOS / Android app's own version, which the apps add to their user agent ("ExpenseClaimsApp/1.0.0"). */
export function nativeAppVersion(): string | null {
  if (typeof navigator === 'undefined') return null;
  return /ExpenseClaimsApp\/([\w.]+)/.exec(navigator.userAgent)?.[1] ?? null;
}
