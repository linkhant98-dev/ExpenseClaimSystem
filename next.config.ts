import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Node libraries: keep them out of the bundler.
  serverExternalPackages: ['pg', 'exceljs', 'bcryptjs', 'nodemailer', 'pdf-lib'],
  // The claim form PDF reads the built-in logo from disk.
  outputFileTracingIncludes: { '/api/claims/[id]/form': ['./public/sunfix-logo.png'] },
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
