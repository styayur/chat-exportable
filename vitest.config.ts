import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    css: true,
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
    testTimeout: 60000,
    hookTimeout: 60000,
    environmentOptions: {
      jsdom: {
        url: "http://localhost/chat-exportable/",
      },
    },
  },
});
