import { defineConfig } from '@playwright/test';

/*
 * End-to-end run against the production build (`npm run test:e2e:prod`, which
 * builds first). Only specs that need no development-only hook are included;
 * the pixel/scene assertions of viewer3d and measurements run on the dev server.
 * The opt-in benchmark (BENCHMARK=1) belongs here, as production timings are
 * the ones recorded in docs/tracker.md. So does the opt-in presentation capture
 * (CAPTURE=1, `npm run capture:demo`).
 */
const baseURL = 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: [
    'workbench.spec.ts',
    'surfaces.spec.ts',
    'exports.spec.ts',
    'importErrors.spec.ts',
    'cleanup.spec.ts',
    'demoPath.spec.ts',
    'bundledSamples.spec.ts',
    'benchmark.spec.ts',
    'capture.spec.ts',
  ],
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chrome-prod', use: { browserName: 'chromium', channel: 'chrome' } }],
  webServer: {
    command: 'npx vite preview --host 127.0.0.1 --port 4173 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
