/** @type {import('next').NextConfig} */
const nextConfig = {
  // Emits .next/standalone/server.js so the production image can ship just the
  // built app plus node_modules/next instead of the whole dependency tree.
  // Standalone output must also copy `public/` and `.next/static` manually -
  // the Dockerfile production stage does both.
  output: 'standalone',

  // Fail the build rather than ship a page that silently breaks at runtime.
  reactStrictMode: true,
};

export default nextConfig;