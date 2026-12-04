import { expect, test } from "../../portal/e2e/support/gates.js";

import { t } from "../lib/i18n/en.js";
import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { enrollNewAdmin, signInWithTotp } from "./support/flow.js";
import {
  chooseBoundMode,
  createDraft,
  field,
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
  await expect(page.getByRole("group", { name: EARLIEST })).toHaveCount(0);

  await chooseBoundMode(page, EARLIEST, t("questions.constraint.boundModeFixed"));
  await expect(page.getByRole("group", { name: EARLIEST })).toBeVisible();
  await expect(resolvedLine(page)).toHaveCount(0);

  await chooseBoundMode(page, EARLIEST, t("questions.constraint.boundModeToday"));
  await expect(page.getByRole("group", { name: EARLIEST })).toHaveCount(0);
  await expect(resolvedLine(page)).toHaveCount(1);
  const today = await resolvedLine(page).textContent();
  expect(today).toMatch(/\d{4}/u);

  await chooseBoundMode(page, LATEST, t("questions.constraint.boundModeOffset"));
  await expect(field(page, t("questions.constraint.boundAmount"))).toHaveValue("1");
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
  await setNumericConstraint(page, t("questions.constraint.boundAmount"), "90");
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

  // Today is after a year before today, and the rail says so without resolving either end.
  await expect(page.locator('[data-rail-panel="constraints"]')).toContainText("1 issue");
});

test("a fixed date is still fillable through the same panel", async ({ page }) => {
  test.setTimeout(180_000);
  await signInWithTotp(page, EMAIL, totpSecret);

  await createDraft(page, slugFor("fixed"), "date");
  await openPanel(page, "constraints");
  await fillDate(page, EARLIEST, "01012030");

  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  await expect(page.getByRole("group", { name: EARLIEST })).toContainText("2030");
  await expect(resolvedLine(page)).toHaveCount(0);
});

test("the panel holds together either side of the compact breakpoint", async ({ page }) => {
  test.setTimeout(180_000);
  await signInWithTotp(page, EMAIL, totpSecret);

  await createDraft(page, slugFor("widths"), "date");
  await openPanel(page, "constraints");
  await chooseBoundMode(page, EARLIEST, t("questions.constraint.boundModeOffset"));

  for (const width of [390, 640, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(resolvedLine(page)).toBeVisible();
    await expect(field(page, t("questions.constraint.boundAmount"))).toBeVisible();
    const box = await resolvedLine(page).boundingBox();
    expect(box?.width ?? 0).toBeLessThanOrEqual(width);
  }
});
