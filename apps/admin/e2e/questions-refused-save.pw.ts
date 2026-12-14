import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { enrollNewAdmin, warmSignIn } from "./support/flow.js";
import { createDraft, field, openPanel, setNumericConstraint } from "./support/questions.js";
import { t } from "../lib/i18n/en.js";

test.describe.configure({ mode: "serial" });

const EMAIL = uniqueAdminEmail("refusedsave");
const RUN = Date.now().toString(36);

const SMALLEST = t("questions.constraint.min");
const LARGEST = t("questions.constraint.max");

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
});

test("the sign-in screen is served before anything types into it", async ({ page }) => {
  test.setTimeout(300_000);
  await warmSignIn(page);
});

test("a refused bound is corrected on the other field and the next save posts", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await enrollNewAdmin(page, EMAIL);

  await createDraft(page, `e2e-refused-${RUN}`, "number");
  await openPanel(page, "constraints");

  await setNumericConstraint(page, SMALLEST, "10");
  await setNumericConstraint(page, LARGEST, "5");

  const posts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST") posts.push(request.url());
  });

  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText(t("questions.issue.numberMinAboveMax"))).toBeVisible();
  await expect(page.getByText("Draft saved.")).toHaveCount(0);
  expect(posts.length, "the refusal came from the action, not from the page").toBeGreaterThan(0);

  // The refusal names the smallest value; the author corrects the other end of the same pair.
  await expect(field(page, SMALLEST)).toHaveAttribute("aria-invalid", "true");
  expect(
    await field(page, SMALLEST).evaluate((node) => (node as HTMLInputElement).validity.customError),
    "a refusal the browser holds would block every later submit",
  ).toBe(false);

  const refusals = posts.length;
  await setNumericConstraint(page, LARGEST, "20");
  await page.getByRole("button", { name: "Save draft" }).click();

  await expect(page.getByText("Draft saved.")).toBeVisible();
  expect(posts.length, "the corrected definition reached the action").toBeGreaterThan(refusals);

  await page.reload();
  await openPanel(page, "constraints");
  await expect(field(page, SMALLEST)).toHaveValue("10");
  await expect(field(page, LARGEST)).toHaveValue("20");
});
