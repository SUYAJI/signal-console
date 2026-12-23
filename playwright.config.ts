import { defineConfig } from '@playwright/test';

// The browser tests run against the built site, in the Chrome that is already installed.
// WebGL runs in software there, so these check behavior, not speed.
export default defineConfig({
  testDir: './tests/browser',
  fullyParallel: false,
  workers: 1,
  // software rendering on a shared machine is slow, so the limits are generous
  timeout: 240_000,
  expect: { timeout: 20_000 },
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4176/',
    channel: 'chrome',
    viewport: { width: 1280, height: 720 },
    permissions: ['clipboard-read', 'clipboard-write'],
    launchOptions: { args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] },
  },
  webServer: { command: 'npm run preview -- --host 127.0.0.1 --port 4176 --strictPort', url: 'http://127.0.0.1:4176/', reuseExistingServer: false },
});
