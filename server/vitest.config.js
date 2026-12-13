import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 60000,
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL || 'postgres://tally:tally@localhost:54329/tally_test',
      NODE_ENV: 'test',
      LOGIN_RATE_LIMIT: '1000',
    },
  },
});
