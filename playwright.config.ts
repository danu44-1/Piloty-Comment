import { defineConfig, devices } from "@playwright/test";
import { config } from "dotenv";

// Variabel dari .env.test diteruskan ke webServer (next build dan next start)
config({ path: ".env.test" });

const PORT = 3100; // berbeda dari next dev agar tidak memakai server pengembangan
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1, // satu basis data uji bersama
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "setup",
      testMatch: /.*\.setup\.ts/,
    },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["setup"],
    },
  ],
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `${BASE_URL}/auth/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      ...process.env,
      DATABASE_URL: process.env.DATABASE_URL ?? "",
      SANDI_UJI: process.env.SANDI_UJI ?? "",
      BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? "",
      BETTER_AUTH_URL: BASE_URL,
      YOUTUBE_OEMBED_URL:
        process.env.YOUTUBE_OEMBED_URL ?? "https://www.youtube.com/oembed",
      YOUTUBE_DEFAULT_VIDEO_ID:
        process.env.YOUTUBE_DEFAULT_VIDEO_ID ?? "dQw4w9WgXcQ",
    },
  },
});
