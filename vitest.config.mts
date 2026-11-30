import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["actions/**/*.test.ts", "src/**/*.test.ts", "tests/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["actions/**/src/**/*.ts", "src/lib/**/*.ts"],
      exclude: ["**/index.ts", "**/*.test.ts"],
    },
  },
});
