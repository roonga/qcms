import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { rulesNotRun } from "@roonga/qcms-e2e-support/axe";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { TEST_PASSWORD, createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { expectNoViolations } from "./support/axe-sweep.js";
import {
  accountTrigger,
  enrollNewAdmin,
  freshTotpCode,
  readSetupKey,
  submitSignIn,
  submitTotp,
} from "./support/flow.js";
import { waitForHydration } from "./support/hydration.js";

// Each test needs its own browser context to retain the shared console gate.

const EMAIL = uniqueAdminEmail("a11y");

let totpSecret = "";

test.beforeAll(async () => {
  await createTestAdmin(EMAIL, { siteAdministrator: true });
});

/** Enrolls first if this worker has not, then leaves the page signed out as the caller expects. */
async function enrolledSignedOut(page: Page): Promise<void> {
  if (totpSecret !== "") return;
  totpSecret = await enrollNewAdmin(page, EMAIL);
  await page.context().clearCookies();
}

// A retry runs after the file's later tests, which may already have enrolled EMAIL in its worker.
async function unenrolledAccount(): Promise<string> {
  if (totpSecret === "") return EMAIL;
  const fresh = uniqueAdminEmail("a11y-again");
  await createTestAdmin(fresh, { siteAdministrator: true });
  return fresh;
}

test("the signed-out and failure states have zero violations", async ({ page }) => {
  await page.goto("/sign-in");
  await expectNoViolations(page, "signed-out");

  // Next adds a route-announcer alert outside main during hydration; scope to the page's own alert.
  await page.goto("/sign-in?error=1");
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await expectNoViolations(page, "sign-in error");

  await page.goto("/sign-in?throttled=1");
  await expectNoViolations(page, "sign-in throttled");

  await page.goto("/sign-in?expired=1");
  await expectNoViolations(page, "session expired");
});

test("the forced password-change screen has zero violations", async ({ page }) => {
  // Changing the provisional password clears its flag, so use an account separate from the shared auth fixture.
  const provisional = uniqueAdminEmail("a11ypw");
  await createTestAdmin(provisional, { mustChangePassword: true });
  await submitSignIn(page, provisional);
  await expect(page).toHaveURL(/\/change-password$/);
  await expectNoViolations(page, "forced password change");

  await page.goto("/change-password?mismatch=1");
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await expectNoViolations(page, "forced password change, mismatch");
});

test("the enrollment and recovery-code states have zero violations", async ({ page }) => {
  const email = await unenrolledAccount();
  await submitSignIn(page, email);
  await expect(page).toHaveURL(/\/two-factor\/enroll$/);
  await expectNoViolations(page, "2FA enrollment");

  const secret = await readSetupKey(page);
  if (email === EMAIL) totpSecret = secret;
  await submitTotp(page, secret);

  await expect(page).toHaveURL(/\/two-factor\/recovery-codes$/);
  await expectNoViolations(page, "recovery-codes display");
  await page.getByRole("button", { name: "I have saved these codes" }).click();
  await expect(page).toHaveURL(/\/questions$/);
});

// Keep the unique suffix decimal: base-36 timestamps could contain the account's initials.
// The address must lack both initials so axe cannot pass label-in-name on the address alone.
const MISMATCH_NAME = "Zoe Wren";
const MISMATCH_INITIALS = "ZW";
const MISMATCH_EMAIL = `e2e.labelinname.${Date.now().toString(10)}@admin.test`;

test("the account trigger passes label-in-name for an account whose address cannot supply its initials", async ({
  page,
}) => {
  for (const letter of MISMATCH_INITIALS.toLowerCase()) {
    expect(
      MISMATCH_EMAIL.toLowerCase(),
      `the address must not contain "${letter}", or label-content-name-mismatch can pass without the monogram being in the name`,
    ).not.toContain(letter);
  }

  await createTestAdmin(MISMATCH_EMAIL, { name: MISMATCH_NAME });
  await enrollNewAdmin(page, MISMATCH_EMAIL);

  const trigger = accountTrigger(page);
  await expect(trigger).toHaveText(MISMATCH_INITIALS);
  await expect(trigger).toHaveAccessibleName(
    `${MISMATCH_INITIALS}, account menu for ${MISMATCH_EMAIL}`,
  );

  // Explicitly enable the experimental rule; runOnly alone still excludes its tag.
  const results = await new AxeBuilder({ page })
    .include(".qcms-topbar")
    .options({
      runOnly: { type: "rule", values: ["label-content-name-mismatch"] },
      rules: { "label-content-name-mismatch": { enabled: true } },
    })
    .analyze();

  expect(
    rulesNotRun(results, ["label-content-name-mismatch"]),
    "the rule this test is entirely about did not join the run, so its verdict says nothing",
  ).toEqual([]);
  expect(
    results.violations.map(
      (v) => `${v.id}: ${v.nodes.map((node) => node.target.join(" ")).join(" | ")}`,
    ),
    "label-content-name-mismatch on the topbar, for an account whose address cannot mask it",
  ).toEqual([]);
});

test("the 2FA challenge and its recovery variant have zero violations", async ({ page }) => {
  await enrolledSignedOut(page);
  await submitSignIn(page, EMAIL);
  await expect(page).toHaveURL(/\/two-factor\/challenge$/);
  await expectNoViolations(page, "2FA challenge");

  await page.goto("/two-factor/challenge?error=1");
  await expectNoViolations(page, "2FA challenge error");

  await page.getByRole("link", { name: "Use a recovery code instead" }).click();
  await expect(page).toHaveURL(/\/two-factor\/recovery$/);
  await expectNoViolations(page, "2FA recovery entry");
});

test("the whole auth loop is reachable by keyboard alone", async ({ page }) => {
  await enrolledSignedOut(page);
  // Keep keyboard typing and Enter: fill would not prove keyboard reachability.
  // Hydration waits protect controlled inputs; toPass also covers dev-server document replacement.
  await expect(async () => {
    await page.goto("/sign-in");
    await waitForHydration(page);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Email")).toBeFocused();
    await page.keyboard.type(EMAIL);
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Password")).toBeFocused();
    await page.keyboard.type(TEST_PASSWORD);
    await expect(page.getByLabel("Email")).toHaveValue(EMAIL, { timeout: 1000 });
    await expect(page.getByLabel("Password")).toHaveValue(TEST_PASSWORD, { timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/\/two-factor\/challenge$/);
  const code = await freshTotpCode(totpSecret);
  await expect(async () => {
    await page.goto("/two-factor/challenge");
    await waitForHydration(page);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(page.getByLabel(/Six-digit code/)).toBeFocused();
    await page.keyboard.type(code);
    await expect(page.getByLabel(/Six-digit code/)).toHaveValue(code, { timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Verify" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/questions$/);
});
