import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { globals: false, testTimeout: 300_000, include: ['src/**/*.test.ts'] },
});
