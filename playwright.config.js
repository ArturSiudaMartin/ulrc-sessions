import { defineConfig, devices } from '@playwright/test';

process.loadEnvFile('.env');   // the account tests use the Supabase test project, like the app's dev server

// Every page check runs on an Android-sized phone (Chromium) and an iPhone-sized phone (WebKit, Safari's engine).
export default defineConfig({
  testDir: 'e2e',
  timeout: 120000,
  expect: { timeout: 15000 },   // the free test database sometimes stalls for several seconds; checks wait for it (and only take longer when they fail)
  fullyParallel: true,
  workers: 2,   // more at once trips the test project's limits on logins and new accounts, and is barely faster
  use: { baseURL: 'http://localhost:5174' },
  projects: [
    { name: 'android', use: { ...devices['Pixel 7'] } },
    { name: 'iphone', use: { ...devices['iPhone 14'] } }
  ],
  webServer: { command: 'npx vite --port 5174 --strictPort', url: 'http://localhost:5174', reuseExistingServer: true }
});
