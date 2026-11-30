import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests', timeout: 30000, workers: 1, reporter: 'list',
  use: { channel: 'chromium', baseURL: 'http://127.0.0.1:5187', viewport: { width: 1440, height: 1050 }, launchOptions: { args: ['--enable-unsafe-swiftshader'] } },
  webServer: { command: 'node node_modules/vite/bin/vite.js apps/playground --host 127.0.0.1 --port 5187 --strictPort', url: 'http://127.0.0.1:5187', reuseExistingServer: !process.env.CI },
});
