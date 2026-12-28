import type { Locator, Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";

import {
  claimLinkFor,
  createTestAdmin,
  signInLinkFor,
  uniqueAdminEmail,
} from "./support/admin-account.js";
import { fillStable, readSetupKey, submitTotp } from "./support/flow.js";
import { waitForHydration } from "./support/hydration.js";

// The claim is the only door into an account a Site administrator created: the link is
// emailed, so this spec takes the token the message would carry and drives the screen.

const EMAIL = uniqueAdminEmail("claim");
// The claim spends its link, so the tests that read an unspent link keep one of their own.
const CLAIMING = uniqueAdminEmail("claiming");

const REFUSED = "This link has expired or was used. Ask a Site administrator to resend it.";

const CHOSEN_PASSWORD = `e2e-claimed-${Buffer.from(crypto.getRandomValues(new Uint8Array(18))).toString("base64url")}`;

let token = "";
let claimToken = "";

function field(page: Page, name: string): Locator {
  return page.getByRole("textbox", { name, exact: true });
}

// Next adds a route-announcer alert outside main during hydration; scope to the page's own alert.
function alertText(page: Page): Locator {
  return page.getByRole("main").getByRole("alert");
}

async function expectRefusedLink(page: Page): Promise<void> {
  await expect(
    page.getByRole("heading", { level: 1, name: "This link cannot be used" }),
  ).toBeVisible();
  await expect(alertText(page)).toHaveText(REFUSED);
  await expect(page.getByRole("button", { name: "Continue" })).toHaveCount(0);
}

async function fillClaim(page: Page, next: string, confirm: string): Promise<void> {
  await fillStable(field(page, "Password"), next);
  await fillStable(field(page, "Confirm password"), confirm);
}

test.beforeAll(async () => {
  await createTestAdmin(EMAIL, { claimed: false });
  token = await signInLinkFor(EMAIL);
  await createTestAdmin(CLAIMING, { claimed: false });
  claimToken = await signInLinkFor(CLAIMING);
});

test("a link with no token offers no form at all", async ({ page }) => {
  await page.goto("/claim");
  await expectRefusedLink(page);
});

test("a live link states that it works once and lasts 72 hours", async ({ page }) => {
  await page.goto(`/claim?token=${encodeURIComponent(token)}`);
  await expect(page.getByRole("heading", { level: 1, name: "Set up your sign-in" })).toBeVisible();
  await expect(
    page.getByText("It can be used once and lasts 72 hours.", { exact: false }),
  ).toBeVisible();
});

test("an unknown token is refused with the same answer", async ({ page }) => {
  await page.goto("/claim?token=not-a-token-that-was-ever-issued");
  await fillClaim(page, CHOSEN_PASSWORD, CHOSEN_PASSWORD);
  await Promise.all([
    page.waitForURL(/\/claim\?linkRefused=1$/),
    page.getByRole("button", { name: "Continue" }).click(),
  ]);
  await expectRefusedLink(page);
});

test("the screen refuses two passwords that differ, without spending the link", async ({
  page,
}) => {
  // Its own link: the proof that the link survived is that it still claims the account.
  const email = uniqueAdminEmail("claimmismatch");
  await createTestAdmin(email, { claimed: false });
  const link = `/claim?token=${encodeURIComponent(await signInLinkFor(email))}`;
  await page.goto(link);
  await fillClaim(page, CHOSEN_PASSWORD, `${CHOSEN_PASSWORD}x`);
  await Promise.all([
    page.waitForURL(/mismatch=1/),
    page.getByRole("button", { name: "Continue" }).click(),
  ]);
  await expect(alertText(page)).toContainText("did not match");

  await page.goto(link);
  await fillClaim(page, CHOSEN_PASSWORD, CHOSEN_PASSWORD);
  await Promise.all([
    page.waitForURL(/\/two-factor\/enroll$/),
    page.getByRole("button", { name: "Continue" }).click(),
  ]);
});

test("the screen is operable from the keyboard alone, with focus visible", async ({ page }) => {
  await page.goto(`/claim?token=${encodeURIComponent(token)}`);
  await waitForHydration(page);

  const order = [
    field(page, "Password"),
    field(page, "Confirm password"),
    page.getByRole("button", { name: "Continue" }),
  ];
  await order[0]?.focus();
  for (const [index, control] of order.entries()) {
    if (index > 0) await page.keyboard.press("Tab");
    await expect(control).toBeFocused();
  }

  const outline = await page.evaluate(() => {
    const active = document.activeElement;
    if (active === null) return "";
    const style = window.getComputedStyle(active);
    return `${style.outlineStyle}|${style.outlineWidth}`;
  });
  expect(outline).not.toMatch(/^none\|/);
});

test.describe("a claimed link", () => {
  test.describe.configure({ mode: "serial" });

  test("the claim sets a password, then forces the second factor before the shell", async ({
    page,
  }) => {
    await page.goto(`/claim?token=${encodeURIComponent(claimToken)}`);
    await fillClaim(page, CHOSEN_PASSWORD, CHOSEN_PASSWORD);
    await Promise.all([
      page.waitForURL(/\/two-factor\/enroll$/),
      page.getByRole("button", { name: "Continue" }).click(),
    ]);

    // The account is still unclaimed here, so no admin route answers it.
    await page.goto("/questions");
    await expect(page).toHaveURL(/\/two-factor\/enroll$/);

    await page.goto("/two-factor/enroll");
    const secret = await readSetupKey(page);
    await submitTotp(page, secret);
    await expect(page).toHaveURL(/\/two-factor\/recovery-codes$/);
    await page.getByRole("button", { name: "I have saved these codes" }).click();
    await expect(page).toHaveURL(/\/questions$/);
    await expect(page.getByRole("heading", { name: "Questions", exact: true })).toBeVisible();
  });

  test("the spent link is refused on a second use", async ({ page }) => {
    await page.goto(`/claim?token=${encodeURIComponent(claimToken)}`);
    await fillClaim(page, `${CHOSEN_PASSWORD}-again`, `${CHOSEN_PASSWORD}-again`);
    await Promise.all([
      page.waitForURL(/\/claim\?linkRefused=1$/),
      page.getByRole("button", { name: "Continue" }).click(),
    ]);
    await expectRefusedLink(page);
  });

  test("a factor-only reset asks for the password the account kept, once", async ({ page }) => {
    // Its own account: a reset returns one to unclaimed, which would take the shared account
    // out from under the tests that follow. The path is the one the message carries, hint and
    // all, so the screen reads its form from the link rather than from any server.
    const email = uniqueAdminEmail("claimreset");
    await createTestAdmin(email);
    const { claimPath } = await claimLinkFor(email, { purpose: "reset" });
    await page.goto(claimPath);

    await expect(
      page.getByRole("heading", { level: 1, name: "Set up your second factor again" }),
    ).toBeVisible();
    await expect(field(page, "Your current password")).toBeVisible();
    await expect(field(page, "Password")).toHaveCount(0);
    await expect(field(page, "Confirm password")).toHaveCount(0);

    // A wrong password spends the link, so the remedy named is a resend rather than a retry.
    await fillStable(field(page, "Your current password"), `${CHOSEN_PASSWORD}-not-it`);
    await Promise.all([
      page.waitForURL(/\/claim\?passwordIncorrect=1$/),
      page.getByRole("button", { name: "Continue" }).click(),
    ]);
    await expect(alertText(page)).toContainText("the link has now been used");
    await expect(alertText(page)).toContainText("Ask a Site administrator to send you a new one.");
  });

  test("the claimed account signs in with the password it chose", async ({ page }) => {
    await page.goto("/sign-in");
    await fillStable(page.getByLabel("Email"), CLAIMING);
    await fillStable(page.getByLabel("Password"), CHOSEN_PASSWORD);
    await Promise.all([
      page.waitForURL(/\/two-factor\/challenge$/),
      page.getByRole("button", { name: "Sign in" }).click(),
    ]);
  });
});
