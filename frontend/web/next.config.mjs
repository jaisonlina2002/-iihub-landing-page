import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Headers applied to every response the web app serves.
 *
 * HSTS is the important one: without it the first visit can be downgraded to
 * plain HTTP, which is how session cookies are actually stolen. It is emitted
 * only for production builds so `next dev` on http://localhost:3000 keeps
 * working.
 *
 * CSP is deliberately minimal rather than a strict `script-src`. Next's App
 * Router emits inline bootstrap scripts, so a real script policy needs nonces
 * wired through the document; a wrong one breaks the app in a way that is hard
 * to notice until a user reports a blank page. These three directives have no
 * downside and close framing, plugin and base-tag injection, which is the
 * useful half. `frame-ancestors` is the modern replacement for X-Frame-Options
 * and both are sent for older browsers.
 */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(self)',
  },
  {
    key: 'Content-Security-Policy',
    value: "object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
  },
  // The site is served through the gateway (APISIX, which is nginx). nginx
  // holds a response back in its buffers by default, which would stop a page
  // from streaming (loading states, Suspense). This tells it to pass each
  // chunk on at once; nginx removes the header before the browser sees it.
  { key: 'X-Accel-Buffering', value: 'no' },
];

if (process.env.NODE_ENV === 'production') {
  securityHeaders.push({
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains',
  });
}

const appDir = path.dirname(fileURLToPath(import.meta.url));
// frontend/: holds this app and frontend/shared. `next dev` uses Turbopack,
// which only compiles files under its root, so the root must include shared/.
const frontendDir = path.join(appDir, '..');
const isDev = process.env.NODE_ENV === 'development';

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Emits .next/standalone/server.js so the production image can ship just the
  // built app plus node_modules/next instead of the whole dependency tree.
  // Standalone output must also copy `public/` and `.next/static` manually -
  // the Dockerfile production stage does both.
  output: 'standalone',

  // Lets a build be checked into another folder (NEXT_DIST_DIR=.next-verify) without
  // touching the .next a running `next dev` is using. Unset, it is the usual .next.
  distDir: process.env.NEXT_DIST_DIR || '.next',

  // Fail the build rather than ship a page that silently breaks at runtime.
  reactStrictMode: true,

  // Do not advertise the framework: it is a known fingerprint for scanners.
  poweredByHeader: false,

  // Next 15 guesses the workspace root from lockfiles and would pick the repo
  // root (it has its own package-lock.json), nesting server.js under
  // .next/standalone/frontend/. Pin it to this app so the standalone layout is
  // the same locally and in the Docker build (whose context is frontend).
  // In dev it matches the Turbopack root instead (Next wants the two equal);
  // dev never writes the standalone output, so the build layout is unchanged.
  outputFileTracingRoot: isDev ? frontendDir : appDir,

  // Dev only: production builds still use webpack (`next build`).
  ...(isDev ? { turbopack: { root: frontendDir } } : {}),

  // frontend/shared (code for web and mobile) lives outside this folder and is
  // imported as @shared/*: let Next compile it like the app's own files.
  experimental: { externalDir: true },

  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
