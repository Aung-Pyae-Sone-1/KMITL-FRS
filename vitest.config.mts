import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    include: ["tests/**/*.test.ts"],
    fileParallelism: false, // the test files share one database
    // Fixed here on purpose, never read from .env.local: the tests delete everything in this database.
    env: { MONGODB_URI: "mongodb://127.0.0.1:27017/kmitl-frs-test", JWT_SECRET: "test-only-secret" },
  },
});
