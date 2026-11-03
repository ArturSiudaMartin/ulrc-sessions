import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => ({
  test: {
    include: ['{tests,db}/**/*.test.js'],
    env: loadEnv(mode, process.cwd(), ''),   // the database tests read the test project's keys from .env
    testTimeout: 60000, hookTimeout: 120000,
    fileParallelism: false   // the database test files change who the admins are, so they run one after another
  }
}));
