import { defineConfig } from 'vitest/config';

/** Runs every workspace's tests from the repo root (each project has its own config). */
export default defineConfig({
  test: {
    projects: ['packages/core', 'packages/store', 'apps/web'],
  },
});
