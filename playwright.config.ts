import { defineConfig, devices } from "@playwright/test";

const port = 4330;
/** End-to-end checks against the production build: `npm run build && npm run e2e`. */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  workers: 6,
  timeout: 45_000,
  reporter: "line",
  use: { baseURL: `http://localhost:${port}`, channel: "chromium", launchOptions: { args: ["--use-angle=metal"] } },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 860 } } },
    { name: "phone", use: { ...devices["Pixel 7"], channel: "chromium" } },
  ],
  webServer: { command: `npx next start -p ${port}`, port, reuseExistingServer: true },
});
