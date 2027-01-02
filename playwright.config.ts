import { chromium, defineConfig, devices } from "@playwright/test";

import { ADMIN_BASE_URL, ADMIN_PORT } from "./apps/admin/e2e/support/harness-config.js";
import { preflightBrowserLibraries } from "./apps/portal/e2e/support/browser-libs.js";
import {
  API_BASE_URL,
  API_PORT,
  FIXED_INTERNAL_TOKEN,
  HARNESS_BRAND_LOGO,
  HARNESS_BRAND_NAME,
  HARNESS_CORNERS,
  HARNESS_FONT,
  HARNESS_FONTS,
  HARNESS_THEME,
  OTEL_SERVICE_NAMES,
  OTLP_ENDPOINT,
  OTLP_EXPORT_TIMEOUT_MS,
  OTLP_PORT,
  OTLP_SCHEDULE_DELAY_MS,
  PORTAL_PORT,
} from "./apps/portal/e2e/support/harness-config.js";
import {
  PORT_SEAT,
  PREFLIGHT_DONE_VAR,
  seatPreflight,
} from "./apps/portal/e2e/support/port-seat.js";
import { browserShard } from "./scripts/browser-shard.mjs";
import { ensureBrowsers } from "./scripts/playwright-browsers.mjs";
import { clearDevBuilds } from "./scripts/verify-browser-detached.mjs";

// Read BEFORE the preflight, which is what sets the sentinel.
const FIRST_LOAD = process.env[PREFLIGHT_DONE_VAR] !== "1";
// A free port yields `false`, so a lost bind race fails loudly rather than adopting another
// worktree's server.
const ADOPTABLE = seatPreflight();

function chromiumExecutablePath(): string | undefined {
  try {
    return chromium.executablePath();
  } catch {
    return undefined;
  }
}

// Lanes share one browser cache, so a neighbour's install can have removed the pinned build
// since the last run. Downloading it here beats discovering it at the first launch.
ensureBrowsers({ executablePath: chromiumExecutablePath() });

// A downloaded browser whose OS libraries are missing fails every test minutes later
// with "Target page, context or browser has been closed". Silent when it cannot tell.
if (FIRST_LOAD) preflightBrowserLibraries();

if (FIRST_LOAD) {
  process.stdout.write(
    `[playwright] port seat ${String(PORT_SEAT)}: portal ${String(PORTAL_PORT)}, ` +
      `api ${String(API_PORT)}, admin ${String(ADMIN_PORT)}, otlp ${String(OTLP_PORT)}\n`,
  );
}

const PORT = PORTAL_PORT;

/**
 * `QCMS_HARNESS_BUILD=1` makes each wrapper build its app and serve it with `next start`,
 * so no route is compiled on its first visit. The wait has to cover that build, which no
 * dev server pays, and the flag is unset everywhere else including CI.
 */
const PRODUCTION_SERVERS = process.env.QCMS_HARNESS_BUILD === "1";
const SERVER_TIMEOUT_MS = PRODUCTION_SERVERS ? 900_000 : 180_000;

if (FIRST_LOAD && PRODUCTION_SERVERS) {
  process.stdout.write("[playwright] QCMS_HARNESS_BUILD=1: serving production builds\n");
}

// A dev server started over a warm `.next-dev` can reload `/sign-in` without end, so a plain
// run clears it the way the detached gate does, and leaves it while anything may serve from it.
if (FIRST_LOAD && !PRODUCTION_SERVERS) {
  clearDevBuilds({
    note: (line) => {
      process.stdout.write(`[playwright] ${line}\n`);
    },
  });
}

// Undefined for an unsharded run, which is every local one.
const SHARD = browserShard();

if (FIRST_LOAD && SHARD) process.stdout.write(`[playwright] ${SHARD.summary}\n`);

const MULTI_VIEWPORT_SPECS = [
  "**/kitchen-sink-flow.pw.ts",
  "**/a11y-axe.pw.ts",
  "**/a11y-keyboard.pw.ts",
  "**/repeat-stacked.pw.ts",
  "**/submit-refusal.pw.ts",
  "**/submit-refusal-repeat.pw.ts",
  "**/relative-date-bounds.pw.ts",
  "**/control-height.pw.ts",
];

export default defineConfig({
  testDir: "./apps/portal/e2e",
  // `.pw.ts` so Vitest, which globs `*.{test,spec}.ts`, never collects these (ADR-23).
  testMatch: "**/*.pw.ts",
  // Projects inherit this, which is what keeps a shard whole across all four of them.
  testIgnore: SHARD?.ignore,
  outputDir: "./apps/portal/.playwright/output",
  // In order: the admin warm-up loads and hydrates sign-in once the portal's setup has booted the API.
  globalSetup: ["./apps/portal/e2e/global-setup.ts", "./apps/admin/e2e/global-setup.ts"],
  globalTeardown: "./apps/portal/e2e/global-teardown.ts",
  fullyParallel: false,
  // A single `next dev` compiles routes on demand and slows sharply under concurrent
  // load, which breaks the keyboard specs' timing.
  workers: 1,
  forbidOnly: !!process.env.CI,
  // A request can exceed its wait under CI load; Playwright still reports a retried test
  // as flaky. Local runs stay at 0 so a real regression is never masked.
  retries: process.env.CI ? 2 : 0,
  // Booting Testcontainers Postgres in globalSetup takes ~30-60s on a cold pull.
  timeout: 60_000,
  // The second reporter annotates an unexpected failure with host and neighbour-seat
  // load, so a neighbouring lane's contention is not read as this branch's regression.
  reporter: [["list"], ["./apps/portal/e2e/support/contention-reporter.ts"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    screenshot: process.env.CI ? "only-on-failure" : "off",
    trace: process.env.CI ? "on-first-retry" : "off",
    // Under the test timeout, so a hung action is named rather than reported only as the
    // test running out of time. Generous enough for a route `next dev` has not compiled.
    actionTimeout: 30_000,
  },
  projects: [
    {
      // Named "mobile-chromium" to match the committed visual snapshot baselines.
      name: "mobile-chromium",
      use: { ...devices["Pixel 7"] },
    },
    {
      name: "tablet-chromium",
      testMatch: MULTI_VIEWPORT_SPECS,
      use: { ...devices["Desktop Chrome"], viewport: { width: 768, height: 1024 } },
    },
    {
      name: "desktop-chromium",
      testMatch: MULTI_VIEWPORT_SPECS,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
    {
      name: "admin-chromium",
      testDir: "./apps/admin/e2e",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 800 },
        baseURL: ADMIN_BASE_URL,
      },
    },
  ],
  webServer: [
    {
      // A wrapper, not `next dev` directly, so the server log is teed to the capture file
      // the log gate scans. Over plain http the session cookie is not `secure`, which the
      // loopback origin below keeps permitted rather than a boot refusal.
      command: `node ./apps/portal/e2e/support/portal-server.mjs`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !process.env.CI && ADOPTABLE.has("portal"),
      timeout: SERVER_TIMEOUT_MS,
      env: {
        PORTAL_PORT: String(PORT),
        QCMS_PORTAL_BASE_URL: `http://localhost:${PORT}`,
        QCMS_API_BASE_URL: API_BASE_URL,
        QCMS_INTERNAL_TOKEN: FIXED_INTERNAL_TOKEN,
        // Matches the composed API's `QCMS_MOUNT: "all"`, so the portal serves `test`'s
        // respondent surface at `/test` (ADR-40, Q21).
        QCMS_PORTAL_ENVIRONMENTS: "test",
        // Also the switch that makes the portal's `instrumentation.ts` register OTel.
        OTEL_EXPORTER_OTLP_ENDPOINT: OTLP_ENDPOINT,
        // Use JSON so the receiver can grep raw payloads for answer values; protobuf encoding would hide them.
        OTEL_EXPORTER_OTLP_PROTOCOL: "http/json",
        OTEL_SERVICE_NAME: OTEL_SERVICE_NAMES.portal,
        // Both pipelines: without the BLRP pair, log records run on the SDK default.
        OTEL_BSP_SCHEDULE_DELAY: OTLP_SCHEDULE_DELAY_MS,
        OTEL_BSP_EXPORT_TIMEOUT: OTLP_EXPORT_TIMEOUT_MS,
        OTEL_BLRP_SCHEDULE_DELAY: OTLP_SCHEDULE_DELAY_MS,
        OTEL_BLRP_EXPORT_TIMEOUT: OTLP_EXPORT_TIMEOUT_MS,
        // Non-default on purpose: a run at the shipped default cannot tell a value read
        // from config apart from a literal that happens to match it.
        QCMS_PORTAL_THEME: HARNESS_THEME,
        QCMS_PORTAL_CORNERS: HARNESS_CORNERS,
        QCMS_PORTAL_FONT: HARNESS_FONT,
        QCMS_PORTAL_FONTS: HARNESS_FONTS,
        QCMS_PORTAL_BRAND_NAME: HARNESS_BRAND_NAME,
        QCMS_PORTAL_BRAND_LOGO: HARNESS_BRAND_LOGO,
        // `QCMS_PORTAL_DENSITY` is deliberately unset: `theming.pw.ts` measures the
        // Comfortable defaults on rendered controls, so setting it here breaks that spec.
      },
    },
    {
      // Handed no database URL and no auth secret: better-auth lives in the API (ADR-35).
      command: `node ./apps/admin/e2e/support/admin-server.mjs`,
      // `/healthz`, not `/`: Playwright reads a 5xx as "not started" and gates globalSetup
      // on readiness, so probing a page that needs the API would wait on globalSetup.
      url: `${ADMIN_BASE_URL}/healthz`,
      reuseExistingServer: !process.env.CI && ADOPTABLE.has("admin"),
      timeout: SERVER_TIMEOUT_MS,
      env: {
        ADMIN_PORT: String(ADMIN_PORT),
        QCMS_ADMIN_BASE_URL: ADMIN_BASE_URL,
        QCMS_API_BASE_URL: API_BASE_URL,
        QCMS_INTERNAL_TOKEN: FIXED_INTERNAL_TOKEN,
        OTEL_EXPORTER_OTLP_ENDPOINT: OTLP_ENDPOINT,
        OTEL_EXPORTER_OTLP_PROTOCOL: "http/json",
        OTEL_SERVICE_NAME: OTEL_SERVICE_NAMES.admin,
        OTEL_BSP_SCHEDULE_DELAY: OTLP_SCHEDULE_DELAY_MS,
        OTEL_BSP_EXPORT_TIMEOUT: OTLP_EXPORT_TIMEOUT_MS,
        OTEL_BLRP_SCHEDULE_DELAY: OTLP_SCHEDULE_DELAY_MS,
        OTEL_BLRP_EXPORT_TIMEOUT: OTLP_EXPORT_TIMEOUT_MS,
        QCMS_PORTAL_THEME: HARNESS_THEME,
        QCMS_PORTAL_BRAND_NAME: HARNESS_BRAND_NAME,
        QCMS_PORTAL_BRAND_LOGO: HARNESS_BRAND_LOGO,
        QCMS_PORTAL_ENVIRONMENTS: "test",
        // Pinned although `required` is already the default: `next dev` fills an undefined
        // variable from `apps/admin/.env.local`, where a developer may have weakened it.
        QCMS_ADMIN_2FA: "required",
        QCMS_FLAG_AGENT_AUTHORING: "fake",
        // Matches the composed API's own flag, so the drawer offers the derive row the
        // `theme-derive` spec drives. `appearance-drawer.test.tsx` covers the row's absence.
        QCMS_FLAG_THEME_DERIVE: "on",
      },
    },
  ],
});
