import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.PORT ?? 4321);
const url = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  use: { baseURL: url },
  webServer: {
    command: 'npm run preview:ci',
    url,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
