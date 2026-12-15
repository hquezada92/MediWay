import { defineConfig } from '@playwright/test';

// The backend API (http://localhost:5080) must already be running
// (dev stack: `docker compose up` or `dotnet run` from backend/).
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  use: {
    baseURL: 'http://localhost:4200',
  },
  webServer: {
    command: 'npm run start -- --host 0.0.0.0 --port 4200',
    url: 'http://localhost:4200',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
