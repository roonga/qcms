import { defineProject } from "vitest/config";

import { APP_ALIAS, APP_ROOT } from "./vitest.config.ts";

export default defineProject({
  test: {
    name: "qcms-admin-dom",
    root: APP_ROOT,
    environment: "jsdom",
    // Idle-host worst case is 2.5 s (the form-builder accept retries); six times that, so host load
    // does not turn a slow render into a bare timeout.
    testTimeout: 15_000,
    setupFiles: ["./vitest.setup.ts"],
    include: ["**/*.test.tsx"],
  },
  resolve: {
    alias: APP_ALIAS,
  },
});
