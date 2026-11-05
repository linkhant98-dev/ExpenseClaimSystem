import { execSync } from 'node:child_process';
import type { NextConfig } from 'next';
import pkg from './package.json';

/* Version shown in the app: package.json version, plus the commit it was built from (Vercel sets VERCEL_GIT_COMMIT_SHA). */
const commit = (() => {
  if (process.env.VERCEL_GIT_COMMIT_SHA) return process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 7);
  try { return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return 'dev'; }
})();

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: pkg.version, NEXT_PUBLIC_BUILD: commit, NEXT_PUBLIC_BUILD_DATE: new Date().toISOString().slice(0, 10) },
  // Node libraries: keep them out of the bundler.
  serverExternalPackages: ['pg', 'exceljs', 'bcryptjs', 'nodemailer', 'pdf-lib'],
  // Printed forms read the built-in logo from disk when no logo has been uploaded.
  outputFileTracingIncludes: Object.fromEntries(['/api/claims/[id]/form', '/api/claims/[id]/voucher', '/api/claims/[id]/settlement-form', '/api/funds/[id]/cashbook/vouchers', '/api/branding/voucher-preview']
    .map((r) => [r, ['./public/sunfix-logo.png']])),
  poweredByHeader: false,
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Robots-Tag', value: 'noindex' },
      ],
    }];
  },
};

export default nextConfig;
