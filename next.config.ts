import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  transpilePackages: ['geist'],
  // Bank configs are read at runtime from ./banks
  outputFileTracingIncludes: { '/api/**/*': ['./banks/**/*', './studio-materials/**/*'] }
};

export default nextConfig;
