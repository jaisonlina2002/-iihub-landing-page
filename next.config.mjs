/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  basePath: '/-iihub-landing-page',
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
