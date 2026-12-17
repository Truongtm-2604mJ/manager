import { defineConfig } from '@playwright/test';

const viewport = { width: 360, height: 740 };

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4173', viewport },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', viewport } },
    { name: 'firefox', use: { browserName: 'firefox', viewport } },
  ],
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
