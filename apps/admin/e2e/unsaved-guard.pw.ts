import type { Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { enrollNewAdmin, fillStable, signInWithTotp } from "./support/flow.js";
import { createForm, field as formField, openFormDetails } from "./support/forms.js";
import { waitForHydration } from "./support/hydration.js";
import { createDraft, draftLabel, field } from "./support/questions.js";
import { t } from "../lib/i18n/en.js";

test.describe.configure({ mode: "serial" });

const EMAIL = uniqueAdminEmail("unsaved");
const RUN = Date.now().toString(36);

let totpSecret = "";

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
});

function questionsLink(page: Page) {
  return page
    .getByRole("navigation", { name: t("nav.label") })
    .getByRole("link", { name: t("nav.questions"), exact: true });
}

function unloadArmed(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
}

async function saveQuestion(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(t("questions.editor.saved"))).toBeVisible();
}

test("1405 heads the question page with its label, the id beside it", async ({ page }) => {
  test.setTimeout(180_000);
  totpSecret = await enrollNewAdmin(page, EMAIL);
  const slug = `e2e-heading-${RUN}`;
  const questionId = `q_${slug.replaceAll("-", "_")}`;
  await createDraft(page, slug, "shortText");

  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1 })).toHaveText(draftLabel("shortText"));
  await expect(main.getByTestId("qcms-question-head-meta")).toContainText(questionId);

  const long = `Préférence-d'établissement-${"x".repeat(120)}`;
  await fillStable(field(page, t("questions.editor.label")), long);
  await saveQuestion(page);
  await page.reload();

  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(main.getByRole("heading", { level: 1, name: long, exact: true })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `a long label wraps rather than overflowing at ${String(width)}`).toBe(0);
  }
});

test("1087 A16 asks before a link leaves an edited question, and not once it is saved", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.setViewportSize({ width: 1280, height: 900 });
  const slug = `e2e-unsaved-${RUN}`;
  await createDraft(page, slug, "shortText");
  const detail = page.url();

  expect(await unloadArmed(page), "nothing changed, so nothing to warn about").toBe(false);

  const label = field(page, t("questions.editor.label"));
  await fillStable(label, "An edited label");
  expect(await unloadArmed(page)).toBe(true);

  await questionsLink(page).click();
  const dialog = page.getByRole("alertdialog", { name: t("unsaved.title") });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: t("unsaved.stay") })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(page.url()).toBe(detail);
  await expect(label).toHaveValue("An edited label");

  await questionsLink(page).click();
  await dialog.getByRole("button", { name: t("unsaved.leave") }).click();
  await page.waitForURL(/\/questions$/u);

  await page.goto(detail);
  await waitForHydration(page);
  await fillStable(label, "A saved label");
  await saveQuestion(page);
  expect(await unloadArmed(page), "a saved edit is not warned about").toBe(false);
  await questionsLink(page).click();
  await page.waitForURL(/\/questions$/u);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("1087 A16 asks before a link leaves a builder edit no save can store", async ({ page }) => {
  test.setTimeout(180_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.setViewportSize({ width: 1280, height: 900 });
  const formId = await createForm(page, `e2e-unsaved-${RUN}`, "Unsaved guard");

  expect(await unloadArmed(page), "an untouched builder warns about nothing").toBe(false);
  await questionsLink(page).click();
  await page.waitForURL(/\/questions$/u);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  await page.goto(`/forms/${formId}`);
  await openFormDetails(page);
  // A form with no steps pauses autosave, so this edit is held on the screen only.
  await fillStable(formField(page, "Form title"), "Unsaved guard, renamed");
  await expect(page.getByTestId("qcms-autosave-paused")).toBeVisible();
  expect(await unloadArmed(page)).toBe(true);

  await questionsLink(page).click();
  const dialog = page.getByRole("alertdialog", { name: t("unsaved.title") });
  await expect(dialog).toContainText(t("unsaved.body.draft"));
  await dialog.getByRole("button", { name: t("unsaved.stay") }).click();
  await expect(dialog).toHaveCount(0);
  await expect(formField(page, "Form title")).toHaveValue("Unsaved guard, renamed");

  await questionsLink(page).click();
  await dialog.getByRole("button", { name: t("unsaved.leave") }).click();
  await page.waitForURL(/\/questions$/u);
});
