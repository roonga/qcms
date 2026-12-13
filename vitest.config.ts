import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

import { nodeEngineRefusal } from "./scripts/node-engine.mjs";

// Every package's test task loads this file, so the forced turbo run refuses the wrong Node here.
const engineRefusal = nodeEngineRefusal();
if (engineRefusal !== undefined) throw new Error(engineRefusal);

// Scheduling groups require the same worker budget across projects.
const MAX_WORKERS = "25%";

/**
 * `fsModuleCache` is off: the cache is one directory shared by every Vitest process in the checkout
 * and invalidating it is an `rm -rf`, so concurrent processes race to an `ENOTEMPTY` startup error.
 */
const PROJECT_DEFAULTS = { maxWorkers: MAX_WORKERS, fsModuleCache: false } as const;

/**
 * Use explicit projects to apply the shared worker defaults. Always supply a name so --project can select
 * the project rather than its array index.
 */
function workspaceProjects(parent: string, overrides: Record<string, object> = {}): object[] {
  const parentDirectory = fileURLToPath(new URL(parent, import.meta.url));
  return readdirSync(parentDirectory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `${parentDirectory}/${entry.name}`)
    .filter((root) => existsSync(`${root}/package.json`))
    .map((root) => {
      const manifest: unknown = JSON.parse(readFileSync(`${root}/package.json`, "utf8"));
      const name = String((manifest as { readonly name?: unknown }).name);
      const own = `${root}/vitest.config.ts`;
      return existsSync(own)
        ? { extends: own, test: { name, root, ...PROJECT_DEFAULTS, ...overrides[name] } }
        : { extends: true, test: { name, root, ...PROJECT_DEFAULTS, ...overrides[name] } };
    });
}

// An inline project's `root` resolves against the process cwd, and turbo runs
// `pnpm test` from inside apps/api, so these are resolved from this file instead.
const API_ROOT = fileURLToPath(new URL("apps/api", import.meta.url));

const REPO_ROOT = fileURLToPath(new URL(".", import.meta.url));

const CREATE_APP_ROOT = fileURLToPath(new URL("packages/create-qcms-app", import.meta.url));

// `scripts/check-coverage-measured.mjs` resolves this same directory from its own
// location; the two have to agree.
const COVERAGE_DIR = fileURLToPath(new URL("coverage", import.meta.url));

export default defineConfig({
  test: {
    ...PROJECT_DEFAULTS,
    projects: [
      ...workspaceProjects("packages", {
        // Idle-host worst case is 1.5 s (the golden-corpus pattern sweep); ten times that, since the axe
        // and conformance cases are the first to stretch under host load.
        "@roonga/qcms-ui": { testTimeout: 15_000 },
      }),
      ...workspaceProjects("apps", {
        // Teardowns (`testDb.teardown()`) wait on the same container host that `CONTAINER_BOOT_TIMEOUT_MS`
        // covers, so they get the same budget as the boot rather than Vitest's 10 s hook default.
        "qcms-api": { hookTimeout: 240_000 },
      }),
      // Listed explicitly because `workspaceProjects` takes one config per directory,
      // so a sibling config file is invisible to it.
      {
        extends: "apps/admin/vitest.dom.config.ts",
        test: {
          name: "qcms-admin-dom",
          root: fileURLToPath(new URL("apps/admin", import.meta.url)),
          ...PROJECT_DEFAULTS,
        },
      },
      // A project of its own so `*.e2e.ts` is not double-run by the `apps/*` project,
      // which globs `*.test.ts`.
      {
        extends: true,
        test: {
          name: "qcms-api-e2e",
          root: API_ROOT,
          include: ["e2e/**/*.e2e.ts"],
          // Only container boot stretches with how many containers the machine is
          // starting at once, so the hook budget is the larger one and matches
          // `CONTAINER_BOOT_TIMEOUT_MS` in `@roonga/qcms-db/testing`.
          testTimeout: 120_000,
          hookTimeout: 240_000,
        },
      },
      // Real model, real money, on demand only: `pnpm agent:eval` runs this project and
      // nothing else does, so it stays out of `pnpm test` and `pnpm verify`.
      {
        extends: true,
        test: {
          name: "qcms-api-agent-eval",
          root: API_ROOT,
          include: ["eval/**/*.eval.ts"],
          // A turn waits on a real model, and a scenario runs several of them.
          testTimeout: 600_000,
          hookTimeout: 240_000,
          fileParallelism: false,
        },
      },
      // Needs the Compose stack `pnpm qcms:scaffold-e2e` stands up, so it stays out of
      // `pnpm test`.
      {
        extends: true,
        test: {
          name: "create-qcms-app-e2e",
          root: CREATE_APP_ROOT,
          include: ["e2e/**/*.e2e.ts"],
          testTimeout: 120_000,
          hookTimeout: 120_000,
        },
      },
      {
        extends: true,
        test: {
          name: "tooling",
          root: REPO_ROOT,
          // Idle-host worst case is 5.1 s (a real process-group reap in agent-loop.test.ts); six times
          // that covers the contention that a lane running beside others produces.
          testTimeout: 30_000,
          include: ["scripts/**/*.test.ts", ".devcontainer/**/*.test.ts"],
        },
      },
    ],
    // Coverage paths are relative to each project root, not the repository.
    // The core coverage script checks that the report contains measured files.
    coverage: {
      provider: "v8",
      include: ["src/**"],
      reporter: ["text", "json-summary"],
      reportsDirectory: COVERAGE_DIR,
      thresholds: {
        lines: 95,
      },
    },
  },
});
