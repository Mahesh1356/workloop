import { defineConfig } from "vitest/config";
import path from "node:path";

// Unit tests only (WL-93): they are pure helpers with no shared database, so files run
// in parallel here. tests/api and tests/db keep the serial vitest.config.ts because
// they share one local Supabase stack.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src"), "server-only": path.resolve(__dirname, "tests/helpers/server-only-stub.ts") } },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: true,
    // isolate stays on (default): unit tests vi.mock server modules; a shared registry
    // would let another file real import win over the mock (WL-93).
    env: { WORKLOOP_DISABLE_RATE_LIMITS: "0" },
    coverage: {
      provider: "v8",
      reporter: ["text-summary", "json-summary"],
      reportsDirectory: "coverage",
      include: ["src/lib/**/*.ts"],
      exclude: ["src/lib/db/types.ts"],
    },
  },
});
