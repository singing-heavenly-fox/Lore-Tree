import { defineConfig } from "vitest/config";

// Fast, zero-DOM unit tests for LoreTree's pure data paths.
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/__tests__/**/*.test.ts"],
    setupFiles: ["src/utils/__tests__/setup.ts"],
  },
});
