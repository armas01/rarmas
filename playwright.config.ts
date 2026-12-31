import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.PORT ?? 4321);
const url = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: 'tests/e2e',
  // GitHub's machines are several times slower than a laptop.
  timeout: process.env.CI ? 90_000 : 30_000,
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  // One more try there, so a hiccup does not hold a deploy back. What is really broken fails twice.
  retries: process.env.CI ? 1 : 0,
  // The github reporter names each failure on the run's page, which can be read without signing in.
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: { baseURL: url },
  webServer: {
    command: 'npm run preview:ci',
    url,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
