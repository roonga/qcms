import { expect, test } from "../../portal/e2e/support/gates.js";

import { accountIdOf } from "./support/admin-account.js";
import { enrolledSweepAdmin, expectNoViolations } from "./support/axe-sweep.js";
import {
  accountTrigger,
  fillStable,
  openAppearance,
  openMenu,
  signInWithTotp,
} from "./support/flow.js";
import { t } from "../lib/i18n/en.js";
import { addOption, chooseType, field, grip, openPanel, pendingRow } from "./support/questions.js";

test.describe.configure({ mode: "serial" });

let email = "";
let totpSecret = "";

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  ({ email, secret: totpSecret } = await enrolledSweepAdmin(browser, "a11yshell"));
});

test("the authenticated shell states have zero violations", async ({ page }) => {
  test.setTimeout(500_000);
  await signInWithTotp(page, email, totpSecret);
  for (const path of [
    "/questions",
    "/questions/new",
    "/forms",
    "/forms/new",

    "/me/access",
    "/operations",
    "/responses",
    "/responses/erasures",
    "/webhooks",
    "/workspaces",
    "/site/workspaces",
    "/settings",
    "/site/accounts",
    "/site/accounts/new",
    `/site/accounts/${await accountIdOf(email)}`,
    "/site/administrators",
    "/site/administrators?q=e2e",
    "/site/approval-requests",
    "/site/approval-requests?status=all",
    "/site/audit",
    "/site/workspaces/new",
    "/site/shared-library",
  ]) {
    await page.goto(path);
    await expectNoViolations(page, `shell ${path}`);
  }
});

test("both topbar menus have zero violations while OPEN, in every mode", async ({ page }) => {
  await signInWithTotp(page, email, totpSecret);

  await openAppearance(page);
  await expectNoViolations(page, "appearance panel open");

  // React Aria switches and radios use visually hidden inputs; the label is the pointer target.
  await page
    .getByRole("switch", { name: /High contrast/u })
    .locator("xpath=ancestor::label[1]")
    .click();
  await page
    .getByRole("radio", { name: "Dark", exact: true })
    .locator("xpath=ancestor::label[1]")
    .click();
  await expectNoViolations(page, "appearance panel open, dark field at high contrast");
  await page.keyboard.press("Escape");

  await openMenu(accountTrigger(page));
  await expectNoViolations(page, "account menu open");
  await page.keyboard.press("Escape");
});

test("the question library, its editor and a question's detail have zero violations", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await signInWithTotp(page, email, totpSecret);

  await page.goto("/questions");
  await expectNoViolations(page, "question library list");

  await page.goto("/questions/new");
  await expectNoViolations(page, "question editor, empty");

  await chooseType(page, "singleChoice");
  const slug = `a11y-question-${Date.now().toString(36)}`;
  await fillStable(field(page, t("questions.create.slug")), slug);
  await fillStable(field(page, "Label"), "Which cover applies?");
  await addOption(page, "Comprehensive");
  await addOption(page, "Third party");
  await expectNoViolations(page, "question editor, option list");

  // Focusing a label reveals the grip and insert controls; their contrast cannot be measured at rest.
  await field(page, "Option 1 label").focus();
  await expectNoViolations(page, "question editor, option grid with a cell editing");

  await grip(page, 0).focus();
  await grip(page, 0).press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  await expectNoViolations(page, "question editor, option row menu open");
  await page.getByRole("menu").press("Escape");

  await page.getByRole("button", { name: "Add option" }).click();
  await expect(pendingRow(page)).toBeFocused();
  await expectNoViolations(page, "question editor, ghost row opened and unnamed");
  await pendingRow(page).blur();

  await Promise.all([
    page.waitForURL(/\/questions\/q_/),
    page.getByRole("button", { name: "Create draft" }).click(),
  ]);
  await expectNoViolations(page, "question detail, editor panel");

  await openPanel(page, "preview");
  await expectNoViolations(page, "question detail, preview panel");
  await openPanel(page, "content");

  await page.getByRole("button", { name: /^Publish version 1$/ }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expectNoViolations(page, "publish confirmation");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();

  await page.getByRole("button", { name: /^Publish version 1$/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toBeHidden();

  await expectNoViolations(page, "frozen published version");
});

test("the message and boolean-label fields have zero violations (048)", async ({ page }) => {
  test.setTimeout(180_000);
  await signInWithTotp(page, email, totpSecret);

  await page.goto("/questions/new");
  await chooseType(page, "shortText");
  await fillStable(
    field(page, t("questions.create.slug")),
    `a11y-messages-${Date.now().toString(36)}`,
  );
  await fillStable(field(page, "Label"), "What is your policy number?");

  await page.getByText("An answer is required", { exact: true }).click();
  await fillStable(field(page, t("questions.constraint.minLength")), "8");
  await fillStable(field(page, t("questions.constraint.maxLength")), "12");
  await fillStable(field(page, "Pattern"), "^[A-Z]{2}[0-9]{6}$");

  const patternVerdict = page.getByTestId("qcms-pattern-verdict");
  await expect(patternVerdict).toBeAttached();
  await expect(patternVerdict).toHaveAttribute("aria-live", "polite");
  await expectNoViolations(page, "question editor, message fields on their placeholders");

  await fillStable(
    field(page, "Message when the answer is too short"),
    "A policy number is 8 characters long.",
  );
  await expectNoViolations(page, "question editor, message fields overridden");

  await page.goto("/questions/new");
  await chooseType(page, "boolean");
  await fillStable(
    field(page, t("questions.create.slug")),
    `a11y-bool-labels-${Date.now().toString(36)}`,
  );
  await fillStable(field(page, "Label"), "Were you at fault?");
  await fillStable(field(page, "Label for the affirmative choice"), "I was at fault");
  await expectNoViolations(page, "question editor, boolean label overrides");
});
