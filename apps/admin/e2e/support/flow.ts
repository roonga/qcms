import { expect, type Locator, type Page } from "@playwright/test";
import { generate } from "otplib";

import { rewindTotpStep, TEST_PASSWORD } from "./admin-account.js";
import { waitForHydration } from "./hydration.js";

// Hydration can overwrite pre-attach input, and dev recompilation can replace the whole document.
// Re-wait inside each retry so a replacement document cannot reopen the hydration race.
export async function fillStable(field: Locator, value: string): Promise<void> {
  await expect(async () => {
    await waitForHydration(field.page());
    await field.fill(value);
    await expect(field).toHaveValue(value, { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
}

// Warm sign-in before a file types into it. A dev server compiling the route for the first
// time can replace the document mid-wait, which destroys the execution context the hydration
// wait runs in, so this retries the whole load rather than failing every test behind it.
export async function warmSignIn(page: Page): Promise<void> {
  await expect(async () => {
    await page.goto("/sign-in");
    await waitForHydration(page);
    await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled({ timeout: 10_000 });
  }).toPass({ timeout: 120_000 });
}

// Serial mode preserves test order, not browser cookies; each test must establish its own session.

// Wait for the redirect to commit before another navigation can race the sign-in POST.
export async function submitSignIn(page: Page, email: string): Promise<void> {
  await page.goto("/sign-in");
  await waitForHydration(page);
  await fillStable(page.getByLabel("Email"), email);
  await fillStable(page.getByLabel("Password"), TEST_PASSWORD);
  await Promise.all([
    page.waitForURL((url) => url.pathname !== "/sign-in" || url.search !== ""),
    page.getByRole("button", { name: "Sign in" }).click(),
  ]);
}

// Read within the enrollment flow: each unconfirmed sign-in provisions a fresh secret.
/** The screen groups the key in fours for reading; the key itself carries no spaces. */
export async function readSetupKey(page: Page): Promise<string> {
  const shown = await page.getByTestId("qcms-setup-key").innerText();
  return shown.replaceAll(" ", "");
}

const TOTP_PERIOD_MS = 30_000;
const spentTotpSteps = new Map<string, number>();
const accountOfSecret = new Map<string, string>();

// The server accepts each time step once, so each call takes a step no earlier one used. Once the
// steps it still accepts are spent, an account this module enrolled or signed in is rewound in the
// database instead of waiting out the period, which a sign-in per test would otherwise pay.
export async function freshTotpCode(secret: string): Promise<string> {
  for (;;) {
    const now = Math.floor(Date.now() / TOTP_PERIOD_MS);
    const step = Math.max(now, (spentTotpSteps.get(secret) ?? now - 1) + 1);
    if (step <= now + 1) {
      spentTotpSteps.set(secret, step);
      return generate({ secret, epoch: (step * TOTP_PERIOD_MS) / 1000 });
    }
    const email = accountOfSecret.get(secret);
    if (email !== undefined) {
      await rewindTotpStep(email);
      spentTotpSteps.delete(secret);
      continue;
    }
    await new Promise((resolve) =>
      setTimeout(resolve, (now + 1) * TOTP_PERIOD_MS - Date.now() + 50),
    );
  }
}

export async function submitTotp(page: Page, secret: string): Promise<void> {
  await fillStable(page.getByLabel(/Six-digit code/), await freshTotpCode(secret));
  await page.getByRole("button", { name: "Verify" }).click();
}

/**
 * A replacement's verify carries the password as well: it is what the new recovery codes are
 * issued against once the swap is done.
 */
export async function submitReplacementTotp(
  page: Page,
  secret: string,
  password: string,
): Promise<void> {
  await fillStable(page.getByLabel(/Six-digit code/), await freshTotpCode(secret));
  await fillStable(page.getByLabel("Your password"), password);
  await page.getByRole("button", { name: "Verify" }).click();
}

export async function submitRecoveryCode(page: Page, code: string): Promise<void> {
  await fillStable(page.getByLabel(/Recovery code/), code);
  await page.getByRole("button", { name: "Verify" }).click();
}

// A narrower persona must specify its own landing route so a wrong redirect cannot pass.
const DEFAULT_LANDING = /\/questions$/;

// Wait for the shell before callers navigate again; the factor POST may still be redirecting.
export async function signInWithTotp(
  page: Page,
  email: string,
  secret: string,
  landing: RegExp = DEFAULT_LANDING,
): Promise<void> {
  accountOfSecret.set(secret, email);
  await submitSignIn(page, email);
  await submitTotp(page, secret);
  await page.waitForURL(landing);
}

// Match accessible names so missing labels fail; account initials are variable and precede the stable suffix.
export function appearanceTrigger(page: Page): Locator {
  return page.getByRole("button", { name: /^Appearance: / });
}

export function accountTrigger(page: Page): Locator {
  return page.getByRole("button", { name: /, account menu for / });
}

// Wait before the first press: retrying a slow toggle can close the menu it just opened.
export async function openMenu(trigger: Locator): Promise<void> {
  await waitForHydration(trigger.page());
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(trigger.page().getByRole("menu")).toBeVisible();
}

export async function openAppearance(page: Page): Promise<void> {
  const trigger = appearanceTrigger(page);
  await waitForHydration(page);
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("dialog", { name: "Appearance" })).toBeVisible();
}

// High contrast is a chosen setting rather than a media query, so a suite that needs it presses
// the control an operator would.
export async function setHighContrast(page: Page, on: boolean): Promise<void> {
  await openAppearance(page);
  const toggle = page.getByRole("switch", { name: /High contrast/u });
  // React Aria hides a switch's input inside its label, so the label is the pointer target.
  if ((await toggle.isChecked()) !== on) await toggle.locator("xpath=ancestor::label[1]").click();
  await expect(toggle).toBeChecked({ checked: on });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Appearance" })).toBeHidden();
}

// The reachable sign-out control is a menu item; the fallback button is hidden while scripting runs.
export async function signOut(page: Page): Promise<void> {
  await openMenu(accountTrigger(page));
  await Promise.all([
    page.waitForURL(/\/sign-in/),
    page.getByRole("menuitem", { name: "Sign out" }).click(),
  ]);
}

// Exercise real enrollment and verification instead of setting a confirmed factor behind the browser.
export async function enrollNewAdmin(
  page: Page,
  email: string,
  landing: RegExp = DEFAULT_LANDING,
): Promise<string> {
  const { secret } = await enrollNewAdminReadingCodes(page, email, landing);
  return secret;
}

/**
 * An administrator enrolled by whichever test signs in first in this worker. A failed test's
 * retry runs in a fresh worker, so it must not rely on an earlier test having enrolled.
 */
export function workerAdmin(
  email: string,
  landing: RegExp = DEFAULT_LANDING,
): { readonly secret: () => string; readonly signIn: (page: Page) => Promise<void> } {
  let secret = "";
  return {
    secret: () => secret,
    async signIn(page) {
      if (secret === "") secret = await enrollNewAdmin(page, email, landing);
      else await signInWithTotp(page, email, secret, landing);
    },
  };
}

/** As {@link enrollNewAdmin}, and reads the codes off the screen before they are dismissed. */
export async function enrollNewAdminReadingCodes(
  page: Page,
  email: string,
  landing: RegExp = DEFAULT_LANDING,
): Promise<{ readonly secret: string; readonly codes: string[] }> {
  await submitSignIn(page, email);
  await expect(page).toHaveURL(/\/two-factor\/enroll$/);
  // The URL can commit before the enrollment DOM is ready for the secret read.
  await waitForHydration(page);
  const secret = await readSetupKey(page);
  accountOfSecret.set(secret, email);
  await submitTotp(page, secret);
  await expect(page).toHaveURL(/\/two-factor\/recovery-codes$/);
  const codes = await recoveryCodesOnScreen(page);
  await page.getByRole("button", { name: "I have saved these codes" }).click();
  await page.waitForURL(landing);
  return { secret, codes };
}

/** The codes the recovery-codes screen is showing, as they are printed. */
export function recoveryCodesOnScreen(page: Page): Promise<string[]> {
  return page.getByRole("list", { name: "Recovery codes" }).getByRole("listitem").allInnerTexts();
}

// Poll after unmounting actions: focus restoration happens in an effect. Return the actual target for diagnostics.
export function activeElementId(page: Page): Promise<string> {
  return page.evaluate(() => {
    const active = document.activeElement;
    if (active === null) return "";
    return active.id === "" ? active.tagName : active.id;
  });
}
