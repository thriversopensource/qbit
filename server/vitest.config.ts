import { defineConfig } from 'vitest/config';

// Tests use the compose containers through their loopback ports, but a separate Mongo database
// and Redis DB index. They never read .env, so they cannot touch a managed cluster.
export default defineConfig({
  test: {
    include: ['tests/**/*.spec.ts'],
    fileParallelism: false,
    testTimeout: 20_000,
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      MONGODB_URI: process.env['TEST_MONGODB_URI'] ?? 'mongodb://127.0.0.1:27018',
      MONGODB_USERNAME: '',
      MONGODB_PASSWORD: '',
      MONGODB_DB_NAME: 'qbit_test',
      REDIS_URL: process.env['TEST_REDIS_URL'] ?? 'redis://127.0.0.1:6379/15',
      ADMIN_EMAIL: 'Admin@Example.com',
      ADMIN_PASSWORD: 'Test-only-admin-1',
      JWT_SECRET: 'test-only-secret-test-only-secret-test-only',
    },
  },
});
