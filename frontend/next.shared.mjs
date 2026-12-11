import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const api = process.env.API_URL || 'http://localhost:5000';

/**
 * Settings every app shares. /api is proxied to the monolith so the browser
 * only ever talks to its own origin and the session cookie is first-party.
 * @type {import('next').NextConfig}
 */
export const shared = {
  transpilePackages: ['@smc/core'],
  turbopack: { root },
  outputFileTracingRoot: root,
  poweredByHeader: false,
  devIndicators: false,
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${api}/api/:path*` }];
  },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'same-origin' },
      ],
    }];
  },
};
