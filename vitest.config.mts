import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      'server-only': path.resolve(import.meta.dirname, 'evals/server-only-stub.ts')
    }
  },
  test: { include: ['evals/**/*.test.ts'], env: { DISPUTE_STEP_MS: '0' } }
});
