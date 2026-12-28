import type { Locator, Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { TEST_PASSWORD, createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import {
  enrollNewAdmin,
  enrollNewAdminReadingCodes,
  fillStable,
  readSetupKey,
  recoveryCodesOnScreen,
  signInWithTotp,
  signOut,
  submitRecoveryCode,
  submitReplacementTotp,
  submitSignIn,
  submitTotp,
} from "./support/flow.js";
import { waitForHydration } from "./support/hydration.js";

// The two acts an account makes on itself from My account, each on an account of its own so
// one test's factor state is not another's.

function authAlert(page: Page): Locator {
  return page.getByRole("main").getByRole("alert");
}

function panel(page: Page, id: string): Locator {
  return page.locator(`#${id}`);
}

async function openPanel(page: Page, id: string): Promise<Locator> {
  await page.goto(`/settings#${id}`);
  await waitForHydration(page);
  return panel(page, id);
}

test("signs out every other session of this account and keeps this one", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const email = uniqueAdminEmail("sessions1321");
  await createTestAdmin(email);
  const secret = await enrollNewAdmin(page, email);

  // A second place the account is signed in, which the button has to end.
  const other = await browser.newContext();
  const elsewhere = await other.newPage();
  await signInWithTotp(elsewhere, email, secret);

  const sessions = await openPanel(page, "sessions");
  await expect(sessions.getByText("Signs this account out everywhere except here.")).toBeVisible();
  await sessions.getByRole("button", { name: "Sign out other sessions" }).click();

  await expect(page).toHaveURL(/\/settings\?sessionsSignedOut=1#sessions$/);
  await expect(page.getByText("This account was signed out everywhere except here.")).toBeVisible();

  // This session is untouched, so nobody signs themselves out.
  await page.goto("/questions");
  await expect(page).toHaveURL(/\/questions$/);

  // The other one is gone, which it learns on its next navigation.
  await elsewhere.goto("/forms");
  await expect(elsewhere).toHaveURL(/\/sign-in$/);
  await other.close();
});

test("replaces the second factor, and the app used before stops working", async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const email = uniqueAdminEmail("replace1321");
  await createTestAdmin(email);
  const old = await enrollNewAdmin(page, email);

  const factor = await openPanel(page, "two-factor");
  await expect(
    factor.getByText(/keeps working until you enter a code from the new one/i),
  ).toBeVisible();

  // A wrong password reaches the vendor's own rate-limited check, and holds nothing.
  await fillStable(factor.getByLabel("Your password"), "not-the-current-password");
  await factor.getByRole("button", { name: "Change authenticator app" }).click();
  await expect(page).toHaveURL(/\/settings\?factorError=1#two-factor$/);
  await expect(authAlert(page)).toContainText("Those details did not match");

  const again = await openPanel(page, "two-factor");
  await fillStable(again.getByLabel("Your password"), TEST_PASSWORD);
  await again.getByRole("button", { name: "Change authenticator app" }).click();

  await expect(page).toHaveURL(/\/two-factor\/enroll$/);
  await expect(
    page.getByRole("heading", { name: "Set up your new authenticator app" }),
  ).toBeVisible();
  await waitForHydration(page);
  const replacement = await readSetupKey(page);
  expect(replacement, "a replacement enrols a new secret").not.toBe(old);

  // Still mid-replacement: the app the account already uses opens a second context, which is
  // the promise the pending column exists to keep.
  const other = await browser.newContext();
  const stillWorking = await other.newPage();
  await signInWithTotp(stillWorking, email, old);
  await other.close();

  await submitReplacementTotp(page, replacement, TEST_PASSWORD);
  await expect(page).toHaveURL(/\/two-factor\/recovery-codes$/);
  const codes = await recoveryCodesOnScreen(page);
  expect(codes.length, "a replacement issues a new set of codes").toBeGreaterThanOrEqual(5);
  await page.getByRole("button", { name: "I have saved these codes" }).click();
  await expect(page).toHaveURL(/\/questions$/);

  // The app the account used before no longer gets in.
  await signOut(page);
  await submitSignIn(page, email);
  await submitTotp(page, old);
  await expect(page).toHaveURL(/\/two-factor\/challenge\?error=1$/);

  // A code from the new set does, so both halves were replaced together.
  await page.goto("/two-factor/recovery");
  await submitRecoveryCode(page, codes[0]!);
  await expect(page).toHaveURL(/\/questions$/);

  // And so does the new app.
  await signOut(page);
  await signInWithTotp(page, email, replacement);
});

test("an abandoned replacement leaves the old app and the old codes working", async ({ page }) => {
  test.setTimeout(240_000);
  const email = uniqueAdminEmail("abandon1321");
  await createTestAdmin(email);
  const { secret: old, codes } = await enrollNewAdminReadingCodes(page, email);

  const factor = await openPanel(page, "two-factor");
  await fillStable(factor.getByLabel("Your password"), TEST_PASSWORD);
  await factor.getByRole("button", { name: "Change authenticator app" }).click();
  await expect(page).toHaveURL(/\/two-factor\/enroll$/);

  // Abandoned here: no code from the new app is ever entered, so nobody holds one and the
  // new recovery codes were never issued. The enrolment screen carries no shell, so the
  // session is dropped rather than signed out of through the account menu.
  await page.context().clearCookies();

  // The app the account already had still signs it in, all the way into the shell.
  await signInWithTotp(page, email, old);

  // And so does a recovery code it saved before the replacement was ever started.
  await signOut(page);
  await submitSignIn(page, email);
  await expect(page).toHaveURL(/\/two-factor\/challenge$/);
  await page.goto("/two-factor/recovery");
  await submitRecoveryCode(page, codes[0]!);
  await expect(page).toHaveURL(/\/questions$/);
});

test("prints a recovery code grouped for reading and takes it back as it was read", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const email = uniqueAdminEmail("grouped1321");
  await createTestAdmin(email);
  await enrollNewAdmin(page, email);

  const codesPanel = await openPanel(page, "recovery-codes");
  await fillStable(codesPanel.getByLabel("Your password"), TEST_PASSWORD);
  await codesPanel.getByRole("button", { name: "Generate new recovery codes" }).click();
  await expect(page).toHaveURL(/\/two-factor\/recovery-codes$/);

  const shown = await page
    .getByRole("list", { name: "Recovery codes" })
    .getByRole("listitem")
    .allInnerTexts();
  // Crockford base32, upper case, in groups of four: no glyph on screen reads two ways.
  for (const code of shown) {
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}( [0-9A-HJKMNP-TV-Z]{4})+$/);
  }

  await page.getByRole("button", { name: "I have saved these codes" }).click();
  await expect(page).toHaveURL(/\/questions$/);

  await signOut(page);
  await submitSignIn(page, email);
  await page.goto("/two-factor/recovery");
  await submitRecoveryCode(page, shown[0]!);
  await expect(page).toHaveURL(/\/questions$/);
});
