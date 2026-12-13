import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  transpilePackages: ['geist'],
  // Node-only server deps (sideband WebSocket, recording storage, audit DB): load from node_modules.
  serverExternalPackages: ['ws', '@google-cloud/storage', 'postgres'],
  // Bank configs are read at runtime from ./banks
  outputFileTracingIncludes: { '/api/**/*': ['./banks/**/*', './studio-materials/**/*'] }
};

export default nextConfig;
