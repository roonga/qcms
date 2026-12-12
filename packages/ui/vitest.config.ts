import { fileURLToPath } from "node:url";

import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "@roonga/qcms-ui",
    root: fileURLToPath(new URL(".", import.meta.url)),
    environment: "jsdom",
    // Idle-host worst case is 1.5 s (the golden-corpus pattern sweep); ten times that, since the axe
    // and conformance cases are the first to stretch under host load.
    testTimeout: 15_000,
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
