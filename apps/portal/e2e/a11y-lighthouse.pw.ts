import { chromium } from "@playwright/test";

import { expect, test } from "./support/gates.js";
import * as chromeLauncher from "chrome-launcher";
import lighthouse from "lighthouse";

import { userDataDirFlag, withChromeProfile } from "./support/chrome-profile.js";
import { PORTAL_PORT } from "./support/harness-config.js";
import { readFixtures } from "./support/fixtures.js";
import { startAnonymousFlow } from "./support/flow.js";
import { startKitchenSink } from "./support/kitchen-sink.js";

const BASE = `http://localhost:${PORTAL_PORT}`;
const SESSION_COOKIE = /^qcms_session_prod_/;

test.describe.configure({ mode: "serial", timeout: 120_000 });

/**
 * Run a Lighthouse accessibility-only audit of `url` and return the 0..1 score.
 * `cookie`, when given, is sent as a request header so a cookie-gated page renders
 * authenticated in Lighthouse's own Chrome.
 */
async function accessibilityScore(url: string, cookie?: string): Promise<number> {
  return withChromeProfile(async (userDataDir) => {
    const chrome = await chromeLauncher.launch({
      chromePath: chromium.executablePath(),
      chromeFlags: [
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu",
        userDataDirFlag(userDataDir),
      ],
      userDataDir,
    });
    try {
      const runnerResult = await lighthouse(url, {
        port: chrome.port,
        onlyCategories: ["accessibility"],
        output: "json",
        logLevel: "error",
        ...(cookie ? { extraHeaders: { Cookie: cookie } } : {}),
      });
      const score = runnerResult?.lhr.categories.accessibility?.score;
      return typeof score === "number" ? score : 0;
    } finally {
      try {
        chrome.kill();
      } catch {
        /* best-effort: leaked temp profile is cleaned by the OS */
      }
    }
  });
}

test("lighthouse a11y=100: entry page", async () => {
  const { slug } = readFixtures();
  const score = await accessibilityScore(`${BASE}/f/${slug}`);
  expect(score).toBe(1);
});

test("lighthouse a11y=100: flow page (authenticated via injected session cookie)", async ({
  page,
  context,
}) => {
  const { slug } = readFixtures();
  await startAnonymousFlow(page, slug);
  const flowUrl = page.url();

  const cookies = await context.cookies();
  const session = cookies.find((c) => SESSION_COOKIE.test(c.name));
  expect(session, "session cookie should be set after starting the flow").toBeTruthy();

  const score = await accessibilityScore(flowUrl, `${session?.name ?? ""}=${session?.value ?? ""}`);
  expect(score).toBe(1);
});

test("lighthouse a11y=100: kitchen-sink flow page (authenticated via injected session cookie)", async ({
  page,
  context,
}) => {
  const { kitchenSinkSlug } = readFixtures();
  await startKitchenSink(page, kitchenSinkSlug);
  const flowUrl = page.url();

  const cookies = await context.cookies();
  const session = cookies.find((c) => SESSION_COOKIE.test(c.name));
  expect(session, "session cookie should be set after starting the flow").toBeTruthy();

  const score = await accessibilityScore(flowUrl, `${session?.name ?? ""}=${session?.value ?? ""}`);
  expect(score).toBe(1);
});

test("lighthouse a11y=100: error message screen", async () => {
  const score = await accessibilityScore(`${BASE}/expired`);
  expect(score).toBe(1);
});

test("lighthouse a11y=100: completion page", async () => {
  const score = await accessibilityScore(`${BASE}/done`);
  expect(score).toBe(1);
});
