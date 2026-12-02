import { defineConfig } from 'vitest/config';

export default defineConfig({
  server: {
    fs: {
      allow: ['../../..'],
    },
  },
  test: {
    globals: true,
    environment: 'node',
    pool: 'forks',
    include: ['tests/contracts/**/*.test.ts'],
    testTimeout: 20000,
    server: {
      deps: {
        external: [/monolith-backend/],
      },
    },
  },
});
