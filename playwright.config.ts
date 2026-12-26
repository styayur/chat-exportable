import { defineConfig, devices, type Project } from "@playwright/test";

const PORT = Number(process.env.CE_E2E_PORT || 4173);
const BASE_URL = `http://127.0.0.1:${PORT}/chat-exportable/`;

const desktopProjects: Project[] = [
  { name: "chromium", use: { ...devices["Desktop Chrome"] } },
  { name: "webkit", use: { ...devices["Desktop Safari"] } },
  { name: "firefox", use: { ...devices["Desktop Firefox"] } },
];
if (process.platform === "win32") {
  const executablePath = process.env.CE_EDGE_EXECUTABLE;
  desktopProjects.push({
    name: "edge",
    use: {
      ...devices["Desktop Edge"],
      ...(executablePath ? { launchOptions: { executablePath } } : { channel: "msedge" }),
    },
  });
}

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  workers: process.env.CI ? 2 : undefined,
  timeout: 90000,
  expect: { timeout: 12000 },
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
  },
  projects: desktopProjects,
  webServer: {
    command: `npm run preview -- --port ${PORT} --strictPort --bypass-lock`,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 180000,
  },
});
