import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    globals: false,
  },
  resolve: {
    alias: {
      '@relay/types': resolve(__dirname, '../../packages/types/src'),
      '@relay/events': resolve(__dirname, '../../packages/events/src'),
    },
  },
});
