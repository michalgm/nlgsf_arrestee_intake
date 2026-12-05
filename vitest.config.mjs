// `npm test` at the root runs every workspace's tests; each project has its own config (or the defaults).
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: ["packages/*", "frontend", "backend"],
  },
});
