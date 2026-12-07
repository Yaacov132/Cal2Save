import { defineConfig, devices } from '@playwright/test';

/**
 * Isolated UI checks for iPhone layouts (WebKit engine).
 * Runs against `next dev` started with NEXT_PUBLIC_QA_BYPASS_AUTH=1 so pages render
 * without an account. All Firebase / Google network calls are blocked in fixtures.ts,
 * so nothing ever reaches the production project.
 */
const PORT = Number(process.env.QA_PORT || 3100);

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  // One retry only for WebKit-on-Windows crashes ("Target closed"); Playwright reports such tests as FLAKY, never as passed.
  retries: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'report' }]],
  outputDir: 'test-results',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'off',
    screenshot: 'only-on-failure',
    locale: 'he-IL',
  },
  webServer: {
    command: `npx next dev -p ${PORT}`,
    cwd: '..',
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
    timeout: 180_000,
    env: { NEXT_PUBLIC_QA_BYPASS_AUTH: '1' },
  },
  projects: [
    { name: 'iphone-se', use: { ...devices['iPhone SE'] } },
    { name: 'iphone-15', use: { ...devices['iPhone 15'] } },
    {
      // iPhone SE with the on-screen keyboard open: ~260px of the 667px screen is gone.
      name: 'iphone-se-keyboard',
      use: { ...devices['iPhone SE'], viewport: { width: 375, height: 400 } },
    },
  ],
});
