import { statSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

// Playwright starts the preview server through the platform shell. On Windows,
// Node uses ComSpec for that, so recover if ComSpec is missing or does not
// point to an executable file (some setups leave a directory there instead).
if (process.platform === 'win32') {
  const comSpec = process.env.ComSpec ?? '';
  let comSpecIsFile: boolean;
  try {
    comSpecIsFile = comSpec !== '' && statSync(comSpec).isFile();
  } catch {
    comSpecIsFile = false;
  }
  if (!comSpecIsFile) {
    process.env.ComSpec = `${process.env.SystemRoot ?? 'C:\\Windows'}\\System32\\cmd.exe`;
  }
}

const PORT = Number(process.env.E2E_PORT ?? 4173);
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [['list'], ['html', { open: 'never' }]],
  timeout: 30_000,
  expect: { timeout: 7_000 },
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: `npm run preview -- --port ${PORT} --strictPort`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
