// End-to-end suite (docs/06_Plan.md P4-13..P4-19). `npm run test:e2e` builds the production app, starts an in-memory
// database + the real API + the preview server (e2e/stack.mjs) and drives real Chromium contexts, one per role.
// See e2e/README.md. One worker: every spec shares the one seeded database and resets it first.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

const HOST = '127.0.0.1';
const WEB = Number(process.env.E2E_WEB_PORT || 47173);
const CTRL = Number(process.env.E2E_CTRL_PORT || 47199);

// @playwright/test is pinned to 1.40.0 because the Chromium it wants (revision 1091) is the one already cached on the
// dev machine and it runs on macOS 12. If it is somewhere else, point CHROME_PATH at it.
const cached = path.join(os.homedir(), 'Library/Caches/ms-playwright/chromium-1091/chrome-mac/Chromium.app/Contents/MacOS/Chromium');
const executablePath = process.env.CHROME_PATH || (fs.existsSync(cached) ? cached : undefined);

export default defineConfig({
  testDir: './e2e/specs',
  outputDir: './e2e/.results',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'e2e/.report' }]] : [['list']],
  use: {
    baseURL: `http://${HOST}:${WEB}`,
    locale: 'bn-BD',
    timezoneId: 'Asia/Dhaka',
    actionTimeout: 10_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: 'node e2e/stack.mjs',
    url: `http://${HOST}:${CTRL}/health`,
    timeout: 300_000, // first run: build + MongoDB download if it is not cached
    reuseExistingServer: false,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
