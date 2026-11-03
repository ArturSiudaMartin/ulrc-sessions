import { defineConfig, devices } from '@playwright/test';

process.loadEnvFile('.env');   // the account tests use the Supabase test project, like the app's dev server

// Every page check runs on an Android-sized phone (Chromium) and an iPhone-sized phone (WebKit, Safari's engine).
export default defineConfig({
  testDir: 'e2e',
  timeout: 120000,
  fullyParallel: true,
  use: { baseURL: 'http://localhost:5174' },
  projects: [
    { name: 'android', use: { ...devices['Pixel 7'] } },
    { name: 'iphone', use: { ...devices['iPhone 14'] } }
  ],
  webServer: { command: 'npx vite --port 5174 --strictPort', url: 'http://localhost:5174', reuseExistingServer: true }
});
