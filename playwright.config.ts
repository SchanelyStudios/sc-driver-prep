import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
const production = process.env.TEST_PRODUCTION === "1";
const port = production ? 3107 : 3000;
const baseURL = "http://127.0.0.1:" + port;
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL,
    browserName: "chromium",
    viewport: { width: 1440, height: 1000 },
    launchOptions: existsSync("/usr/bin/chromium")
      ? { executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] }
      : {},
    trace: "off",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: `npm run ${production ? "start:local" : "dev"} -- --hostname 127.0.0.1 --port ${port}`,
    url: baseURL,
    reuseExistingServer: !production && !process.env.CI,
    timeout: 60_000,
  },
});
