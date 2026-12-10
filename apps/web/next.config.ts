import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const config: NextConfig = {
  // The shared rules package ships TypeScript source; let Next compile it.
  transpilePackages: ['@stakehouse/core'],
  // A self-contained server bundle for the Docker image, traced from the repo root so
  // the workspace packages are included.
  output: 'standalone',
  outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
  poweredByHeader: false,
};

export default config;
