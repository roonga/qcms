import type { Locator, Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { enrollNewAdmin, fillStable, signInWithTotp, warmSignIn } from "./support/flow.js";
import { createDraft, field, openPanel } from "./support/questions.js";

test.describe.configure({ mode: "serial" });

const EMAIL = uniqueAdminEmail("decimalplaces");
const RUN = Date.now().toString(36);

const SCALE = "Decimal places";
const WHOLE = "Whole numbers only";
const SMALLEST = "Smallest value";
const LARGEST = "Largest value";
const MESSAGE = "Message when the answer has too many decimal places";

let totpSecret = "";

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
});

function scale(page: Page): Locator {
  return field(page, SCALE);
}

// The checkbox's own box overlays the input, so a programmatic check is intercepted.
async function toggleWholeNumbers(page: Page): Promise<void> {
  await page.getByText(WHOLE, { exact: true }).click();
}

async function openConstraints(page: Page, slug: string): Promise<void> {
  await createDraft(page, slug, "number");
  await openPanel(page, "constraints");
}

test("the sign-in screen is served before anything types into it", async ({ page }) => {
  test.setTimeout(300_000);
  await warmSignIn(page);
});

test("a scale and whole numbers exclude each other, and the scale survives a reload", async ({
  page,
}) => {
  test.setTimeout(180_000);
  totpSecret = await enrollNewAdmin(page, EMAIL);
  await openConstraints(page, `e2e-dp-exclusive-${RUN}`);

  const whole = page.getByRole("checkbox", { name: WHOLE });
  await fillStable(scale(page), "2");
  await scale(page).blur();
  await expect(whole).not.toBeChecked();

  await toggleWholeNumbers(page);
  await expect(whole).toBeChecked();
  await expect(scale(page)).toHaveValue("");

  await fillStable(scale(page), "3");
  await scale(page).blur();
  await expect(whole).not.toBeChecked();

  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();

  await page.reload();
  await openPanel(page, "constraints");
  await expect(scale(page)).toHaveValue("3");
  await expect(page.getByRole("checkbox", { name: WHOLE })).not.toBeChecked();
});

test("the field holds only a scale the kernel accepts", async ({ page }) => {
  test.setTimeout(180_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await openConstraints(page, `e2e-dp-clamp-${RUN}`);

  await fillStable(scale(page), "9");
  await scale(page).blur();
  await expect(scale(page)).toHaveValue("6");

  await fillStable(scale(page), "0");
  await scale(page).blur();
  await expect(scale(page)).toHaveValue("1");
});

test("a bound keeps the places the question's own scale allows", async ({ page }) => {
  test.setTimeout(180_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await openConstraints(page, `e2e-dp-bound-${RUN}`);

  await fillStable(scale(page), "4");
  await scale(page).blur();

  await fillStable(field(page, SMALLEST), "0.0005");
  await field(page, SMALLEST).blur();
  await expect(field(page, SMALLEST)).toHaveValue("0.0005");
});

test("a saved bound is shown in full after the scale beneath it is lowered", async ({ page }) => {
  test.setTimeout(180_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await openConstraints(page, `e2e-dp-lowered-${RUN}`);

  await fillStable(scale(page), "6");
  await scale(page).blur();
  await fillStable(field(page, SMALLEST), "0.000005");
  await fillStable(field(page, LARGEST), "1000.1235");
  await field(page, LARGEST).blur();

  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();

  await fillStable(scale(page), "2");
  await scale(page).blur();

  await expect(field(page, SMALLEST)).toHaveValue("0.000005");
  await expect(field(page, LARGEST)).toHaveValue("1,000.1235");
});

test("setting a scale offers its validation message", async ({ page }) => {
  test.setTimeout(180_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await openConstraints(page, `e2e-dp-message-${RUN}`);

  await fillStable(scale(page), "2");
  await scale(page).blur();

  await openPanel(page, "messages");
  await expect(field(page, MESSAGE)).toHaveAttribute(
    "placeholder",
    "Answer must have at most 2 decimal place(s)",
  );
});
