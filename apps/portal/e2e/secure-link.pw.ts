import { expect, test } from "./support/gates.js";

import { readFixtures } from "./support/fixtures.js";

test("a valid link redirects into the flow with real step content", async ({ page }) => {
  const { validToken } = readFixtures();
  await page.goto(`/l/${validToken}`);
  await page.waitForURL(/\/s\/ses_/);
  await expect(page.getByText("Any at-fault accident in the last 3 years?")).toBeVisible();
});

test("an expired link shows the friendly expired page", async ({ page }) => {
  const { expiredToken } = readFixtures();
  await page.goto(`/l/${expiredToken}`);
  await page.waitForURL(/\/link-error/);
  await expect(page.getByText("This link has expired")).toBeVisible();
});

test("a consumed one-time link shows the already-used page", async ({ page }) => {
  const { consumedToken } = readFixtures();
  await page.goto(`/l/${consumedToken}`);
  await page.waitForURL(/\/link-error/);
  await expect(page.getByText("This link has already been used")).toBeVisible();
});

test("a revoked link shows the no-longer-active page", async ({ page }) => {
  const { revokedToken } = readFixtures();
  await page.goto(`/l/${revokedToken}`);
  await page.waitForURL(/\/link-error/);
  await expect(page.getByText("This link is no longer active")).toBeVisible();
});

test("a valid link into a closed form shows the closed explanation", async ({ page }) => {
  const { closedFormToken } = readFixtures();
  await page.goto(`/l/${closedFormToken}`);
  await page.waitForURL(/\/link-error/);
  await expect(page.getByText("This form is not accepting responses")).toBeVisible();
});

/**
 * The two kinds whose cause is server to server (a 5xx, a network failure or a 429 on
 * redemption, and a form asking for a challenge this build cannot complete), so the
 * screens are read here and the mapping that reaches them in
 * `apps/portal/lib/link-error.test.ts`.
 */
test("a link the portal could not check does not claim it is invalid", async ({ page }) => {
  await page.goto("/link-error?kind=unavailable");
  await expect(page.getByText("We could not check your link")).toBeVisible();
  await expect(
    page.getByText("We could not check your link just now. Try again in a moment."),
  ).toBeVisible();
  await expect(page.getByText("This link is not valid")).toHaveCount(0);
});

test("a link needing a challenge says what it needs", async ({ page }) => {
  await page.goto("/link-error?kind=challenge");
  await expect(page.getByText("We could not confirm this request")).toBeVisible();
  await expect(page.getByText("This link is not valid")).toHaveCount(0);
});

test("an unrecognised kind stays on the not-valid page", async ({ page }) => {
  await page.goto("/link-error?kind=constructor");
  await expect(page.getByText("This link is not valid")).toBeVisible();
});

test("an unreadable link shows the not-valid page", async ({ page }) => {
  const { invalidToken } = readFixtures();
  await page.goto(`/l/${invalidToken}`);
  await page.waitForURL(/\/link-error/);
  await expect(page.getByText("This link is not valid")).toBeVisible();
});
