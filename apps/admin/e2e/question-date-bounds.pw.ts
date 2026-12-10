import { expect, test } from "../../portal/e2e/support/gates.js";

import { t } from "../lib/i18n/en.js";
import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { enrollNewAdmin, signInWithTotp } from "./support/flow.js";
import {
  boundControlName,
  boundDateGroup,
  boundField,
  boundGroup,
  chooseBoundMode,
  createDraft,
  fillDate,
  openPanel,
  setNumericConstraint,
} from "./support/questions.js";

import type { Page } from "@playwright/test";

test.describe.configure({ mode: "serial" });

const EMAIL = uniqueAdminEmail("date-bounds");
const RUN = Date.now().toString(36);

let totpSecret = "";

const EARLIEST = t("questions.constraint.earliest");
const LATEST = t("questions.constraint.latest");

function slugFor(name: string): string {
  return `e2e-db-${name}-${RUN}`;
}

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
});

function resolvedLine(page: Page) {
  return page.getByTestId("qcms-bound-resolved");
}

test("the three modes are reachable and only a bound from today resolves", async ({ page }) => {
  test.setTimeout(180_000);
  totpSecret = await enrollNewAdmin(page, EMAIL);

  await createDraft(page, slugFor("modes"), "date");
  await openPanel(page, "constraints");

  // No bound set: nothing to resolve and no date control to fill.
  await expect(resolvedLine(page)).toHaveCount(0);
  await expect(boundDateGroup(page, EARLIEST)).toHaveCount(0);

  await chooseBoundMode(page, EARLIEST, t("questions.constraint.boundModeFixed"));
  await expect(boundDateGroup(page, EARLIEST)).toBeVisible();
  await expect(resolvedLine(page)).toHaveCount(0);

  await chooseBoundMode(page, EARLIEST, t("questions.constraint.boundModeToday"));
  await expect(boundDateGroup(page, EARLIEST)).toHaveCount(0);
  await expect(resolvedLine(page)).toHaveCount(1);
  const today = await resolvedLine(page).textContent();
  expect(today).toMatch(/\d{4}/u);

  await chooseBoundMode(page, LATEST, t("questions.constraint.boundModeOffset"));
  await expect(boundField(page, LATEST, t("questions.constraint.boundAmount"))).toHaveValue("1");
  await expect(resolvedLine(page)).toHaveCount(2);
  // A year before today by default, so the two lines cannot read the same day.
  expect(await resolvedLine(page).nth(1).textContent()).not.toBe(today);
});

test("a saved draft keeps the mode and the digest names the interval", async ({ page }) => {
  test.setTimeout(180_000);
  await signInWithTotp(page, EMAIL, totpSecret);

  await createDraft(page, slugFor("saved"), "date");
  await openPanel(page, "constraints");

  await chooseBoundMode(page, EARLIEST, t("questions.constraint.boundModeOffset"));
  await setNumericConstraint(
    page,
    boundControlName(EARLIEST, t("questions.constraint.boundAmount")),
    "90",
  );
  await chooseBoundMode(page, LATEST, t("questions.constraint.boundModeToday"));

  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();

  // The rail digest names the interval, never a resolved day, so a saved question reads the same tomorrow.
  await expect(page.locator('[data-rail-panel="constraints"]')).toContainText(
    "from 90 years before today",
  );
  await expect(page.locator('[data-rail-panel="constraints"]')).toContainText("to today");

  await page.reload();
  await openPanel(page, "constraints");
  await expect(resolvedLine(page)).toHaveCount(2);
});

test("an interval the wrong way round is held as an issue", async ({ page }) => {
  test.setTimeout(180_000);
  await signInWithTotp(page, EMAIL, totpSecret);

  await createDraft(page, slugFor("order"), "date");
  await openPanel(page, "constraints");

  await chooseBoundMode(page, EARLIEST, t("questions.constraint.boundModeToday"));
  await chooseBoundMode(page, LATEST, t("questions.constraint.boundModeOffset"));

  // The interval runs backwards from today, so the save is refused and the rail holds the issue.
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.locator('[data-rail-panel="constraints"]')).toContainText("1 issue");
  await expect(page.getByText("Draft saved.")).toHaveCount(0);
  // Named as an interval either way: a refusal must not resolve a day the author never set.
  await expect(page.locator('[data-rail-panel="constraints"]')).toContainText(
    "from today, to 1 year before today",
  );

  // The refusal names the bound, not any one control, so the bound itself carries it:
  // an issue counted in the rail and shown on no field is an issue the author cannot find.
  const refused = boundGroup(page, EARLIEST);
  await expect(refused).toHaveAttribute("aria-invalid", "true");
  const describedBy = await refused.getAttribute("aria-describedby");
  expect(describedBy).not.toBeNull();
  const shown = page.locator(`#${String(describedBy)}`);
  await expect(shown).toBeVisible();
  await expect(page.locator('[data-testid="qcms-bound-error"]')).toHaveCount(1);

  // The catalog's words, never the engine's own field paths.
  await expect(shown).toHaveText(t("questions.issue.dateMinAboveMax"));

  // Styled as an error: a token the sheet does not define resolves to nothing, which
  // reads as ordinary body text and looks like no refusal at all.
  const [colour, bodyColour] = await Promise.all([
    shown.evaluate((node) => getComputedStyle(node).color),
    page.locator("body").evaluate((node) => getComputedStyle(node).color),
  ]);
  expect(colour, "the refusal is not body-coloured").not.toBe(bodyColour);
  expect(colour, "the refusal has a resolved colour").toMatch(/^(rgb|color|oklch|lab)/u);
});

test("a fixed date is still fillable through the same panel", async ({ page }) => {
  test.setTimeout(180_000);
  await signInWithTotp(page, EMAIL, totpSecret);

  await createDraft(page, slugFor("fixed"), "date");
  await openPanel(page, "constraints");
  await fillDate(page, EARLIEST, "01012030");

  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  await expect(boundDateGroup(page, EARLIEST)).toContainText("2030");
  await expect(resolvedLine(page)).toHaveCount(0);
});

test("the panel holds together either side of the compact breakpoint", async ({ page }) => {
  test.setTimeout(180_000);
  await signInWithTotp(page, EMAIL, totpSecret);

  await createDraft(page, slugFor("widths"), "date");
  await openPanel(page, "constraints");
  await chooseBoundMode(page, EARLIEST, t("questions.constraint.boundModeOffset"));

  for (const width of [390, 639, 641, 1023, 1025, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(resolvedLine(page)).toBeVisible();
    await expect(boundField(page, EARLIEST, t("questions.constraint.boundAmount"))).toBeVisible();
    const box = await resolvedLine(page).boundingBox();
    expect(box?.width ?? 0).toBeLessThanOrEqual(width);
  }
});
