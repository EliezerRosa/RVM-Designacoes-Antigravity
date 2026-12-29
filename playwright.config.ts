import { defineConfig, devices } from '@playwright/test';

// A dedicated server and dedicated loopback fixture host prevent accidental production access.
const fixtureOrigin = 'http://127.0.0.1:4197';
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',
  use: {
    baseURL: fixtureOrigin,
    trace: 'on-first-retry',
    serviceWorkers: 'block',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? {
          launchOptions: { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH },
        } : {}),
      },
    },
  ],
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4197 --strictPort',
    url: fixtureOrigin,
    reuseExistingServer: false,
    env: {
      VITE_SUPABASE_URL: 'http://localhost:4198',
      VITE_SUPABASE_ANON_KEY: 'synthetic-browser-test-only',
      SUPABASE_SERVICE_ROLE_KEY: '',
      VITE_BOT_TOKEN: '',
    },
  },
});
