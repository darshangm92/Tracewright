// The bundled sample journey (T35): npm run sample:build. One browser, one worker, the servers of the E2E fixtures.
import { defineConfig } from '@playwright/test';

export default defineConfig({ testDir: '.', testMatch: 'build.spec.mjs', workers: 1, timeout: 120_000, reporter: 'list' });
