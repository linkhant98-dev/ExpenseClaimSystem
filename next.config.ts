import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Node libraries: keep them out of the bundler.
  serverExternalPackages: ['pg', 'exceljs', 'bcryptjs', 'nodemailer'],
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
