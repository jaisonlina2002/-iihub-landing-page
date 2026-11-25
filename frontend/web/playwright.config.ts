import { defineConfig, devices } from '@playwright/test';

/**
 * Small live smoke against staging, run on the I2HUB self-hosted runner.
 * SMOKE_BASE_URL is the site origin; SMOKE_EMAIL / SMOKE_PASSWORD are optional
 * staging credentials for the signed-in checks. No credentials live in the repo.
 */
const baseURL = (process.env.SMOKE_BASE_URL || 'https://staging.i2hub.in').replace(/\/+$/, '');

export default defineConfig({
  testDir: './smoke',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL,
    ...devices['Desktop Chrome'],
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
