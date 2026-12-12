import { presetEnvironment } from "./support/environment.js";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { enrolledSweepAdmin, expectNoViolations } from "./support/axe-sweep.js";
import { enrollNewAdmin, openMenu, signInWithTotp } from "./support/flow.js";
import {
  addRule,
  addStep,
  chooseOption,
  createForm,
  closeRuleEditor,
  moveStep,
  openFormDetails,
  openRuleEditor,
  openRulePhase,
  pinQuestion,
  rule,
  toggleCheckbox,
  savedStamp,
  toggleTarget,
  waitForSaveAfter,
  waitForSaved,
} from "./support/forms.js";
import { HELD_LANDING, prepareHeldPublish } from "./support/held-publish.js";
import { confirmLifecycle, createDraft, optionIds } from "./support/questions.js";

test.describe.configure({ mode: "serial" });

const OPS_FORM_ID = "frm_auto_quote";

let email = "";
let totpSecret = "";

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  ({ email, secret: totpSecret } = await enrolledSweepAdmin(browser, "a11yforms"));
});

test("the form builder and the condition editor have zero violations", async ({ page }) => {
  test.setTimeout(300_000);
  await signInWithTotp(page, email, totpSecret);

  const run = Date.now().toString(36);
  const choiceSlug = `a11y-cover-${run}`;
  const textSlug = `a11y-notes-${run}`;
  await createDraft(page, choiceSlug, "singleChoice");
  await confirmLifecycle(page, /^Publish version 1$/, "Publish");
  const choiceOption = (await optionIds(page))[0] ?? "";
  await createDraft(page, textSlug, "longText");
  await confirmLifecycle(page, /^Publish version 1$/, "Publish");

  const choiceId = `q_${choiceSlug.replaceAll("-", "_")}`;
  const textId = `q_${textSlug.replaceAll("-", "_")}`;

  await page.goto("/forms");
  await expectNoViolations(page, "form library");

  await page.goto("/forms/new");
  await expectNoViolations(page, "new form");

  const sweepFormId = await createForm(page, `a11y-form-${run}`, "Accessibility sweep form");

  await expectNoViolations(page, "form builder, empty");

  await page.goto(`/forms?q=a11y-form-${run}`);
  await openMenu(page.getByRole("button", { name: "Actions for form Accessibility sweep form" }));
  await expectNoViolations(page, "form library, row menu open");
  await page.keyboard.press("Escape");

  await page.goto(`/forms/${sweepFormId}/move`);
  await expectNoViolations(page, "move form, one workspace");

  await page.goto(`/forms/${sweepFormId}`);

  await addStep(page, "Cover");

  await page.getByRole("button", { name: "Add question from library" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expectNoViolations(page, "library picker dialog");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();

  await pinQuestion(page, choiceId, 1);
  await addStep(page, "Details");
  await pinQuestion(page, textId, 1);
  await waitForSaved(page);

  await expectNoViolations(page, "form builder with steps and pins");

  await openFormDetails(page);

  const validationStatus = page.getByTestId("qcms-validation-status");
  await expect(validationStatus).toBeAttached();
  await expect(validationStatus).toHaveAttribute("aria-live", "polite");
  await expectNoViolations(page, "form builder showing the form's own details");

  const ruleId = await addRule(page);
  const scope = rule(page, ruleId);
  await chooseOption(scope, "Operator", "equals (the whole answer)");
  await chooseOption(scope, "Value", choiceOption);
  await expectNoViolations(page, "rule wizard, the When phase");

  await toggleTarget(page, ruleId, textId, true);
  await expectNoViolations(page, "rule wizard, the Then show phase");

  await page.getByRole("button", { name: "Why these cannot be shown" }).click();
  await expectNoViolations(page, "rule wizard, the target ordering help open");

  await closeRuleEditor(page);

  await expectNoViolations(page, "the rules screen");

  await openFormDetails(page);
  const beforeMoveUp = await savedStamp(page);
  await moveStep(page, "Details", "up");
  // Wait for the debounced edit before crossing routes: the editor reads the server's stored draft.
  await waitForSaveAfter(page, beforeMoveUp);
  await openRuleEditor(page, ruleId);
  await openRulePhase(page, "then");
  await expect(page.getByTestId("qcms-backward-flag")).toBeVisible();
  await expectNoViolations(page, "rule wizard with a backward target flagged");

  await openRulePhase(page, "test");
  // Both benches share child testids; scope to the wizard's bench rather than the screen's bench.
  const benchStatus = page.getByTestId("qcms-bench").getByTestId("qcms-bench-status");
  await expect(benchStatus).toBeAttached();
  await expect(benchStatus).toHaveAttribute("aria-live", "polite");
  await expectNoViolations(page, "rule wizard, the Test phase");

  await closeRuleEditor(page);

  const beforeLeaving = await savedStamp(page);
  await openRuleEditor(page, ruleId);
  await expect(scope.locator('[data-issue-code="RULE_BACKWARD_TARGET"]')).toBeVisible({
    timeout: 30_000,
  });
  await expectNoViolations(page, "rule wizard showing the engine's verdict on the rule");
  // Restore step order: removing the rule's only target would leave a different publish refusal.
  await closeRuleEditor(page);
  await waitForSaveAfter(page, beforeLeaving);
  await openFormDetails(page);
  const beforeMoveDown = await savedStamp(page);
  await moveStep(page, "Details", "down");
  await waitForSaveAfter(page, beforeMoveDown);

  await openFormDetails(page);

  await toggleCheckbox(page, "Require a challenge before answering", true);
  const settingsStatus = page.getByTestId("qcms-form-settings-status");
  await expect(settingsStatus).toBeAttached();
  await expect(settingsStatus).toHaveAttribute("aria-live", "polite");
  await expectNoViolations(page, "form settings on the form's own screen");
});

test("the forms-area unavailable states have zero violations", async ({ browser }) => {
  test.setTimeout(600_000);
  const viewer = uniqueAdminEmail("a11y103viewer");
  await createTestAdmin(viewer, { grants: ["forms.viewer"], owner: false });
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await enrollNewAdmin(page, viewer, /\/(questions|forms|me\/access)/u);
    await presetEnvironment(page, "prod");

    await page.goto("/forms");
    await expect(page.getByTestId("qcms-forms-create")).toBeVisible();
    await expectNoViolations(page, "the forms list to a View forms holder");

    await page.goto(`/forms/${OPS_FORM_ID}`);
    await expect(page.getByTestId("qcms-form-read-only-notice")).toBeVisible();
    await expectNoViolations(page, "a read-only form");

    await page.goto(`/operations/forms/${OPS_FORM_ID}/responses`);
    await expect(page.getByTestId("qcms-responses-unavailable")).toBeVisible();
    await expectNoViolations(page, "responses not available in prod");

    await page.goto(`/operations/forms/${OPS_FORM_ID}/availability`);
    await expect(page.getByTestId("qcms-form-availability-door")).toBeVisible();
    await expectNoViolations(page, "availability without Publish forms");
  } finally {
    await context.close();
  }
});

test("the held draft publish has zero violations for its requester and its approver", async ({
  browser,
}) => {
  test.setTimeout(600_000);
  const fixture = await prepareHeldPublish(browser, "a11y103held");
  for (const [who, account] of [
    ["requester", fixture.requester],
    ["approver", fixture.approver],
  ] as const) {
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await signInWithTotp(page, account.email, account.secret, HELD_LANDING);
      await presetEnvironment(page, "prod");
      await page.goto(`/forms/${fixture.formId}/publish`);
      await expect(page.getByTestId("qcms-held-publish")).toHaveAttribute("data-viewer", who);
      await expectNoViolations(page, `the held draft publish, shown to its ${who}`);
    } finally {
      await context.close();
    }
  }
});
