import type { Page } from "@playwright/test";

import { expect, test } from "./support/gates.js";

import { ACCIDENT_LABEL, chooseAccident, startAnonymousFlow } from "./support/flow.js";
import { readFixtures } from "./support/fixtures.js";
import { waitForHydration } from "./support/hydration.js";

function sessionPath(page: Page): string {
  return new URL(page.url()).pathname;
}

async function openLink(page: Page, path: string): Promise<string> {
  await page.goto(path);
  await page.waitForURL(/\/s\/ses_/);
  await expect(page.getByText(ACCIDENT_LABEL)).toBeVisible();
  await waitForHydration(page);
  return sessionPath(page);
}

test("reopening the entry page offers to continue, and keeps the answers", async ({ page }) => {
  const { slug } = readFixtures();
  await startAnonymousFlow(page, slug);
  const started = sessionPath(page);
  await chooseAccident(page, "Yes");

  const entry = await page.goto(`/f/${slug}`);
  // The page names this browser's own session, so no shared cache may keep it.
  const cacheControl = entry?.headers()["cache-control"] ?? "";
  expect(cacheControl).toContain("no-store");
  expect(cacheControl).not.toMatch(/public|s-maxage/);
  const resume = page.getByRole("link", { name: "Continue where you left off" });
  await expect(resume).toHaveAttribute("href", started);
  await expect(page.getByRole("button", { name: "Start again" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start", exact: true })).toHaveCount(0);

  await resume.click();
  await page.waitForURL((url) => url.pathname === started);
  await expect(page.getByRole("radio", { name: "Yes" })).toBeChecked();

  await page.goto(`/f/${slug}`);
  await page.getByRole("button", { name: "Start again" }).click();
  await page.waitForURL(/\/s\/ses_/);
  expect(sessionPath(page)).not.toBe(started);
});

test("an entry page with no session of this browser's offers only Start", async ({ page }) => {
  const { slug } = readFixtures();
  await page.goto(`/f/${slug}`);
  await expect(page.getByRole("button", { name: "Start", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Continue where you left off" })).toHaveCount(0);
});

test("a test link session does not displace a prod session", async ({ page, context }) => {
  const { slug, testEnvironmentToken } = readFixtures();
  await startAnonymousFlow(page, slug);
  const prodSession = sessionPath(page);

  const testSession = await openLink(page, `/test/l/${testEnvironmentToken}`);
  expect(testSession).toMatch(/^\/test\/s\/ses_/);

  const held = (await context.cookies()).filter((cookie) =>
    cookie.name.startsWith("qcms_session_"),
  );
  expect(held.map((cookie) => [cookie.name.split("_")[2], cookie.path]).sort()).toEqual([
    ["prod", "/"],
    ["test", "/test"],
  ]);
  expect(held.every((cookie) => cookie.httpOnly && cookie.sameSite === "Lax")).toBe(true);

  await page.goto(`/f/${slug}`);
  await expect(page.getByRole("link", { name: "Continue where you left off" })).toHaveAttribute(
    "href",
    prodSession,
  );
});

test("a used one-time link resumes only in the browser that started it", async ({
  page,
  context,
}, testInfo) => {
  const token = readFixtures().resumeOnceTokens[testInfo.retry];
  expect(token, "one unused link per attempt").toBeDefined();

  const started = await openLink(page, `/l/${token ?? ""}`);
  await chooseAccident(page, "Yes");

  expect(await openLink(page, `/l/${token ?? ""}`)).toBe(started);
  await expect(page.getByRole("radio", { name: "Yes" })).toBeChecked();

  await context.clearCookies();
  await page.goto(`/l/${token ?? ""}`);
  await page.waitForURL(/\/link-error/);
  await expect(page.getByText("This link has already been used")).toBeVisible();
});

async function openToChoice(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.waitForURL(/\/choose$/);
  await waitForHydration(page);
}

const IN_PROGRESS = "You have already started this form in this browser";

test("a reusable link opened again offers Continue or Start again, and starts nothing until chosen", async ({
  page,
  context,
}) => {
  const { resumeReusableToken } = readFixtures();
  const link = `/l/${resumeReusableToken}`;
  const started = await openLink(page, link);
  await chooseAccident(page, "Yes");

  await openToChoice(page, link);
  await expect(page.getByRole("heading", { name: IN_PROGRESS })).toBeVisible();
  const resume = page.getByRole("link", { name: "Continue where you left off" });
  await expect(resume).toHaveAttribute("href", started);
  await resume.click();
  await page.waitForURL((url) => url.pathname === started);
  await expect(page.getByRole("radio", { name: "Yes" })).toBeChecked();

  await openToChoice(page, link);
  await page.getByRole("button", { name: "Start again" }).click();
  await page.waitForURL(/\/s\/ses_/);
  const fresh = sessionPath(page);
  expect(fresh).not.toBe(started);
  await expect(page.getByRole("radio", { name: "Yes" })).not.toBeChecked();

  await openToChoice(page, link);
  await expect(page.getByRole("link", { name: "Continue where you left off" })).toHaveAttribute(
    "href",
    fresh,
  );

  await context.clearCookies();
  const elsewhere = await openLink(page, link);
  expect([started, fresh]).not.toContain(elsewhere);
});

test("the choice page is never cached, and with no session held here offers only Start", async ({
  page,
  context,
}) => {
  const { resumeReusableToken } = readFixtures();
  const link = `/l/${resumeReusableToken}`;
  await openLink(page, link);
  const choice = await page.goto(link);
  await page.waitForURL(/\/choose$/);
  // The page names this browser's own session, so no shared cache may keep it.
  const cacheControl = choice?.headers()["cache-control"] ?? "";
  expect(cacheControl).toContain("no-store");
  expect(cacheControl).not.toMatch(/public|s-maxage/);
  const address = new URL(page.url()).pathname;

  await context.clearCookies();
  await page.goto(address);
  await waitForHydration(page);
  await expect(
    page.getByRole("heading", { name: "You are invited to complete this form" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Continue where you left off" })).toHaveCount(0);
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.waitForURL(/\/s\/ses_/);
  await expect(page.getByText(ACCIDENT_LABEL)).toBeVisible();
});

test("a test link's choice stays under the /test prefix", async ({ page }) => {
  const { testEnvironmentToken } = readFixtures();
  const link = `/test/l/${testEnvironmentToken}`;
  const started = await openLink(page, link);
  expect(started).toMatch(/^\/test\/s\/ses_/);

  await page.goto(link);
  await page.waitForURL(/^.*\/test\/l\/[^/]+\/choose$/);
  await waitForHydration(page);
  await expect(page.getByRole("heading", { name: IN_PROGRESS })).toBeVisible();
  await expect(page.getByRole("link", { name: "Continue where you left off" })).toHaveAttribute(
    "href",
    started,
  );
  await page.getByRole("button", { name: "Start again" }).click();
  await page.waitForURL(/\/test\/s\/ses_/);
  expect(sessionPath(page)).not.toBe(started);
});
