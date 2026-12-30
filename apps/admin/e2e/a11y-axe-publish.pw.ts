import { chooseEnvironment } from "./support/environment.js";
import type { Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { enrolledSweepAdmin, expectNoViolations } from "./support/axe-sweep.js";
import { activeElementId, fillStable, signInWithTotp } from "./support/flow.js";
import {
  addRule,
  addStep,
  chooseOption,
  createForm,
  closeRuleEditor,
  openFormDetails,
  pinQuestion,
  rule,
  savedStamp,
  toggleTarget,
  waitForSaveAfter,
} from "./support/forms.js";
import { waitForHydration } from "./support/hydration.js";
import { draftLabel } from "./support/questions.js";
import { environmentLabel } from "../lib/environment.js";
import { t } from "../lib/i18n/index.js";
import { TestConsumer, openDeliverer, openEraseDialog, submitResponse } from "./support/ops.js";
import { chooseDestination, chooseSource, publishDraftThroughWizard } from "./support/publish.js";
import {
  confirmLifecycle,
  createDraft,
  field,
  fillDate,
  FIRST_OPTION_LABEL,
  optionIds,
} from "./support/questions.js";

test.describe.configure({ mode: "serial" });

let email = "";
let totpSecret = "";

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  ({ email, secret: totpSecret } = await enrolledSweepAdmin(browser, "a11ypub"));
});

const OPS_SLUG = "auto";
const OPS_FORM_ID = "frm_auto_quote";

// Use this sweep's own form: responses-ops.pw.ts asserts exact delivery counts on the seed.
// Serial declaration order hands the published form to the operations sweep; filtering tests breaks it.
let pubForm: {
  readonly formId: string;
  readonly slug: string;
  readonly choiceId: string;
  readonly choiceOption: string;
  readonly countId: string;
} | null = null;

// Axe checks scrollable-region-focusable only when content actually overflows.
// Keep the multiline body below RESPONSE_SNIPPET_MAX so storage preserves its height.
const TALL_RESPONSE_BODY = `{\n${Array.from(
  { length: 22 },
  (_, index) => `  "line_${String(index)}": "x"`,
).join(",\n")}\n}`;

// The diff must overflow for axe to check scrollable-region-focusable.
// Use a long title to produce a long canonical-JSON line without changing the rest of the fixture.
const OVERFLOWING_FORM_TITLE =
  "Publish sweep form with a deliberately long title, so the canonical JSON " +
  "definition prints a line no version column can contain without scrolling";

// Select trigger names combine label and value, with the label first.
// The shared chooseOption fallback anchors the label at the end and cannot match these controls.
async function chooseVersion(page: Page, label: string, version: string): Promise<void> {
  const trigger = page.getByRole("button", { name: new RegExp(label) });
  await trigger.click();
  await page.getByRole("option", { name: version, exact: true }).click();
  await expect(trigger).toContainText(version);
}

// The backlog must exceed one deliverer pass so the round helper has to drain multiple batches.
const BACKLOG_EVENTS = 25;

test("publish, preview, history and secure links have zero violations", async ({
  page,
  context,
}) => {
  test.setTimeout(300_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signInWithTotp(page, email, totpSecret);

  const run = Date.now().toString(36);
  const choiceSlug = `a11y-pub-choice-${run}`;
  const countSlug = `a11y-pub-count-${run}`;
  await createDraft(page, choiceSlug, "singleChoice");
  await confirmLifecycle(page, /^Publish version 1$/, "Publish");
  const choiceOption = (await optionIds(page))[0] ?? "";
  await createDraft(page, countSlug, "number");
  await confirmLifecycle(page, /^Publish version 1$/, "Publish");

  const choiceId = `q_${choiceSlug.replaceAll("-", "_")}`;
  const countId = `q_${countSlug.replaceAll("-", "_")}`;

  const slug = `a11y-pub-form-${run}`;
  const formId = await createForm(page, slug, "Publish sweep form");
  await addStep(page, "Cover");
  await pinQuestion(page, choiceId, 1);
  await pinQuestion(page, countId, 1);
  // Capture the save baseline before opening the buffered editor; its Save makes one mutation.
  const beforeRule = await savedStamp(page);
  const ruleId = await addRule(page);
  const scope = rule(page, ruleId);
  await chooseOption(scope, "Condition type", "is exactly (the whole answer)");
  await chooseOption(scope, "Value", FIRST_OPTION_LABEL);
  await toggleTarget(page, ruleId, countId, true);
  // Close the modal before reading the save strip behind its overlay.
  await closeRuleEditor(page);
  await waitForSaveAfter(page, beforeRule);

  await page.goto(`/forms/${formId}`);

  await publishDraftThroughWizard(page, { formId, version: 1, environment: "test" });

  const publishStatus = page.getByTestId("qcms-publish-result-status");
  await expect(publishStatus).toBeAttached();
  await expect(publishStatus).toHaveAttribute("aria-live", "polite");
  await expectNoViolations(page, "publish success");

  await page.goto(`/forms/${formId}`);
  await openFormDetails(page);
  const beforeTitle = await savedStamp(page);
  await fillStable(field(page, "Form title"), OVERFLOWING_FORM_TITLE);
  await waitForSaveAfter(page, beforeTitle);
  await page.reload();
  await publishDraftThroughWizard(page, { formId, version: 2, environment: "test" });

  // Release the published form before the operations sweep starts respondent sessions.
  pubForm = { formId, slug, choiceId, choiceOption, countId };

  await page.goto(`/forms/${formId}/versions`);
  await chooseEnvironment(page, "prod");
  await expect(page.getByTestId("qcms-released-now")).toBeVisible();
  await expectNoViolations(page, "the Versions view, nothing released in prod yet");

  await page.goto(`/forms/${formId}/publish`);
  await expect(page.getByTestId("qcms-publish-source")).toBeVisible();
  await expectNoViolations(page, "the publish wizard, choosing a source");
  await chooseSource(page, "An existing version");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  const destinations = page.getByTestId("qcms-publish-destinations");
  await expect(destinations).toBeVisible();

  await expect(destinations.locator("legend")).toBeFocused();
  await expectNoViolations(page, "the publish wizard, choosing destinations");
  await chooseDestination(destinations, "prod");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  const wizardReview = page.getByTestId("qcms-publish-review");
  await expect(wizardReview).toBeVisible();
  await expect(wizardReview.getByRole("heading", { name: "Review and confirm" })).toBeFocused();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(destinations.locator("legend")).toBeFocused();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(wizardReview).toBeVisible();
  await expectNoViolations(page, "the publish wizard, reviewing one destination");
  await page.getByRole("button", { name: /^Publish to /u }).click();
  await expect(page.getByTestId("qcms-publish-result")).toBeVisible({ timeout: 30_000 });
  await expectNoViolations(page, "the recorded publish outcome");

  await page.goto(`/forms/${formId}/versions`);
  await expect(page.getByTestId("qcms-release-history")).toBeVisible();
  await expectNoViolations(page, "the Versions view with a release history");

  await chooseEnvironment(page, "test");
  await page.goto(`/forms/${formId}/preview`);
  await expect(
    page.getByTestId("qcms-preview-surface").getByText(draftLabel("singleChoice")),
  ).toBeVisible({
    timeout: 60_000,
  });

  const previewStatus = page.getByTestId("qcms-preview-status");
  await expect(previewStatus).toBeAttached();
  await expect(previewStatus).toHaveAttribute("aria-live", "polite");
  await expectNoViolations(page, "draft preview, first step");

  await page.getByTestId("qcms-preview-surface").getByText("Yes, always", { exact: true }).click();
  await expect(
    page.getByTestId("qcms-preview-surface").getByText(draftLabel("number")),
  ).toBeVisible({
    timeout: 30_000,
  });
  await expectNoViolations(page, "draft preview with a branch revealed");

  await page.goto(`/forms/${formId}/versions`);
  await expect(page.getByRole("table", { name: "Versions" })).toBeVisible();
  await expectNoViolations(page, "version history");

  // Assert real overflow before axe: a shorter fixture or wider column would otherwise disable the check silently.
  await chooseVersion(page, "Older version", "v1");
  await chooseVersion(page, "Newer version", "v2");
  const diffRegion = page.locator(".qcms-diff");
  await expect(page.getByTestId("qcms-version-diff")).toBeVisible();
  const overflows = await diffRegion.evaluate((el) => el.scrollWidth > el.clientWidth);
  expect(
    overflows,
    "the fixture diff must overflow horizontally, or scrollable-region-focusable has nothing to fire on and this sweep proves nothing (issue #354)",
  ).toBe(true);
  await expectNoViolations(page, "version diff, overflowing");

  await page.getByRole("link", { name: "View v1", exact: true }).click();
  await expect(page.getByTestId("qcms-version-view")).toBeVisible({ timeout: 60_000 });
  await expectNoViolations(page, "one published version, rendered from storage");

  await page.goto(`/operations/forms/${formId}/links`);
  await chooseEnvironment(page, "prod");
  await expect(page.getByTestId("qcms-links-empty")).toBeVisible();
  // A live region must exist before its content changes for reliable announcements.
  const linksStatus = page.getByTestId("qcms-links-status");
  await expect(linksStatus).toBeAttached();
  await expect(linksStatus).toBeEmpty();
  await expect(linksStatus).toHaveAttribute("aria-live", "polite");
  await expectNoViolations(page, "secure links, none minted");

  await page.getByRole("button", { name: t("forms.links.mint") }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expectNoViolations(page, "mint dialog");

  await fillDate(page, "Expires", "12312030");
  await page
    .getByRole("dialog")
    .getByRole("button", {
      name: t("forms.links.confirmMint", { environment: environmentLabel("prod") }),
      exact: true,
    })
    .click();
  await expect(page.getByTestId("qcms-minted-links")).toBeVisible({ timeout: 30_000 });
  await expectNoViolations(page, "minted links, shown once");

  await page.getByTestId("qcms-minted-links").getByRole("button", { name: "Done" }).click();
  await expect(page.getByTestId("qcms-links-table")).toBeVisible();
  await expectNoViolations(page, "secure links table");

  await page
    .getByTestId("qcms-links-table")
    .getByRole("button", { name: "Revoke" })
    .first()
    .click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expectNoViolations(page, "revoke confirmation");

  await page.getByRole("alertdialog").getByRole("button", { name: "Revoke it" }).click();
  await expect(page.getByTestId("qcms-links-table").getByText("Revoked")).toBeVisible({
    timeout: 30_000,
  });
  await expectNoViolations(page, "secure links table with a revoked link");
});

test("the operations screens have zero violations", async ({ page }) => {
  test.setTimeout(1_200_000);
  await signInWithTotp(page, email, totpSecret);

  const pub = pubForm;
  expect(pub, "the publish sweep above must have published its form first").not.toBeNull();
  if (pub === null) return;

  const consumer = new TestConsumer();

  consumer.status = 500;
  consumer.body = TALL_RESPONSE_BODY;
  await consumer.start();
  const deliverer = openDeliverer();
  try {
    await sweepOperations(page, pub, consumer, deliverer);
  } finally {
    await deliverer.close();
    await consumer.stop();
  }
});

async function sweepOperations(
  page: Page,
  pub: NonNullable<typeof pubForm>,
  consumer: TestConsumer,
  deliverer: ReturnType<typeof openDeliverer>,
): Promise<void> {
  const sessionId = await submitResponse(OPS_SLUG, [
    ["q_at_fault_accident", true],
    ["q_accident_count", 4],
  ]);

  await submitResponse(OPS_SLUG, [["q_at_fault_accident", false]], {
    honeypotField: deliverer.honeypotField,
  });

  await page.goto("/operations");
  await expect(page.getByTestId("qcms-operations-table")).toBeVisible();
  await expectNoViolations(page, "the Operations forms table");

  await page.goto(`/operations/forms/${pub.formId}/availability`);
  await waitForHydration(page);
  await expect(page.getByTestId("qcms-form-availability")).toBeVisible();
  await expectNoViolations(page, "one form's availability");
  await page.getByRole("button", { name: /^Close to new responses in / }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expectNoViolations(page, "close-form confirmation");
  await page.keyboard.press("Escape");

  await page.goto(`/operations/forms/${pub.formId}/erase`);
  await expect(page.getByRole("heading", { level: 1, name: "Erase" })).toBeVisible();
  await expectNoViolations(page, "one form's known-target erasure");

  await page.goto("/responses/erasures");
  await expect(page.getByRole("heading", { name: "Erasure log" })).toBeVisible();
  await expectNoViolations(page, "the erasure log");

  await page.goto(`/operations/forms/${OPS_FORM_ID}/responses`);
  const responses = page.getByTestId("qcms-responses-table");
  await expect(responses).toBeVisible();

  await expect(responses.locator('[data-flagged="true"]').first()).toBeVisible();
  await expect(responses.locator('[data-flagged="false"]').first()).toBeVisible();
  await expectNoViolations(page, "the response browser");

  await page.getByRole("button", { name: "Export", exact: true }).click();
  await expect(page.getByTestId("qcms-export-dialog")).toBeVisible();
  await expectNoViolations(page, "the export dialog");
  await page.keyboard.press("Escape");

  await page.goto(`/operations/forms/${OPS_FORM_ID}/responses/${sessionId}`);
  await expect(page.getByTestId("qcms-response-detail")).toBeVisible();
  await expectNoViolations(page, "a response detail with its ledger");

  await openEraseDialog(page);
  await expect(page.getByTestId("qcms-erase-dialog")).toBeVisible();
  await expectNoViolations(page, "the erasure confirmation");

  await page
    .getByTestId("qcms-erase-dialog")
    .getByRole("textbox", { name: /Type the last 8 characters/ })
    .fill("wrong");
  await expectNoViolations(page, "the erasure confirmation, mismatched");

  await page
    .getByTestId("qcms-erase-dialog")
    .getByRole("textbox", { name: /Type the last 8 characters/ })
    .fill(sessionId.slice(-8));
  await page.getByRole("button", { name: "Erase permanently" }).click();
  await expect(page.getByTestId("qcms-tombstone")).toBeVisible({ timeout: 30_000 });
  await expectNoViolations(page, "the erasure record");

  await page.goto(`/operations/forms/${OPS_FORM_ID}/responses/${sessionId}`);
  await expect(page.getByTestId("qcms-tombstone")).toBeVisible({ timeout: 30_000 });
  await expectNoViolations(page, "the tombstone route, opened cold");

  await page.goto(`/operations/forms/${pub.formId}/webhooks`);
  await expect(page.getByTestId("qcms-webhook-config")).toBeVisible();
  // The secret region must be mounted empty before the one-time reveal to announce it reliably.
  const secretRegion = page.getByTestId("qcms-webhook-secret-region");
  await expect(secretRegion, "the assertive region exists before any secret does").toBeAttached();
  await expect(secretRegion).toBeEmpty();

  await expect(secretRegion).toHaveAttribute("aria-live", "assertive");
  await expect(page.getByTestId("qcms-webhook-status")).toHaveAttribute("aria-live", "polite");
  await expectNoViolations(page, "webhook config with no endpoint");

  await page.getByRole("button", { name: "Add webhook" }).click();
  const create = page.getByTestId("qcms-webhook-url-dialog");
  await expect(create).toBeVisible();
  await expectNoViolations(page, "the add-endpoint dialog");
  await create.getByRole("textbox", { name: "Webhook address" }).fill(consumer.url());
  await create.getByRole("button", { name: "Save webhook" }).click();
  await expect(page.getByTestId("qcms-webhook-secret")).toBeVisible({ timeout: 30_000 });

  await expect(secretRegion.getByTestId("qcms-webhook-secret")).toBeVisible();
  await expectNoViolations(page, "the one-time secret reveal");

  await page.getByRole("button", { name: "I have copied it" }).click();
  await expect(page.getByTestId("qcms-webhooks-table")).toBeVisible();
  await expectNoViolations(page, "the endpoints table");

  await sweepDeliveries(page, pub, consumer, deliverer);
}

// Drain the global dead-letter queue before leaving: responses-ops.pw.ts counts its rows.
async function sweepDeliveries(
  page: Page,
  pub: NonNullable<typeof pubForm>,
  consumer: TestConsumer,
  deliverer: ReturnType<typeof openDeliverer>,
): Promise<void> {
  for (let count = 0; count < 2; count += 1) {
    await submitResponse(pub.slug, [
      [pub.choiceId, pub.choiceOption],
      [pub.countId, 3],
    ]);
  }

  await deliverer.plantBacklog(BACKLOG_EVENTS);

  // A round must reach the newest events behind the backlog; one pass cannot guarantee that.
  const passes = await deliverer.sweep();
  expect(
    passes,
    "the planted backlog must outlast one claim batch, or this proves nothing",
  ).toBeGreaterThan(1);
  await page.goto(`/operations/forms/${pub.formId}/webhooks`);
  const deliveries = page.getByTestId("qcms-deliveries-table");
  await expect(deliveries.locator('[data-status="pending"]')).toHaveCount(2);
  await expectNoViolations(page, "the delivery dashboard with a rejected delivery");

  // Resolve the opened row's aria-controls rather than assuming only one detail panel exists.
  const openedRow = deliveries.locator("tbody tr[data-delivery-id]").first();
  await openedRow.getByRole("button", { name: /^Show request and response/ }).click();
  const panelId =
    (await openedRow
      .getByRole("button", { name: /^Hide request and response/ })
      .getAttribute("aria-controls")) ?? "";
  expect(panelId, "the open row names its panel").toMatch(/^qcms-delivery-detail-/);
  const detail = page.locator(`#${panelId}`);
  await expect(detail.getByTestId("qcms-delivery-response-code")).toHaveText("500");
  const snippet = detail.getByTestId("qcms-delivery-response-body");
  await expect(snippet).toContainText('"line_21"');
  expect(
    await snippet.evaluate((el) => el.scrollHeight > el.clientHeight),
    "the response body must actually overflow, or the keyboard-trap rule cannot fire",
  ).toBe(true);
  await expectNoViolations(page, "the delivery-detail disclosure");

  await deliverer.drive(11);
  await page.reload();
  await expect(deliveries.locator('[data-status="deadLettered"]')).toHaveCount(2);
  await expectNoViolations(page, "the delivery dashboard with a dead-lettered delivery");

  await page.goto("/webhooks");
  const queue = page.getByTestId("qcms-dead-letters-table");
  await expect(queue.locator("tr[data-delivery-id]")).toHaveCount(2);
  await expectNoViolations(page, "the dead-letter queue with a stuck delivery");

  await expect(page.getByTestId("qcms-dead-letters-status")).toHaveAttribute("aria-live", "polite");
  await expect(page.getByTestId("qcms-announcer")).toHaveAttribute("aria-live", "polite");

  consumer.status = 200;
  await queue
    .locator("tr[data-delivery-id]")
    .first()
    .getByRole("button", { name: /^Send response\.submitted to / })
    .click();
  await expect(page.getByTestId("qcms-redeliver-summary")).toHaveText(
    "1 delivery will be sent on the next round.",
  );

  await expect
    .poll(() => activeElementId(page), {
      message: "focus after redelivering one stuck delivery",
      timeout: 5_000,
    })
    .toBe("qcms-dead-letters-heading");
  await expect(queue.locator("tr[data-delivery-id]")).toHaveCount(1);

  await page.getByRole("button", { name: "Send all again" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expectNoViolations(page, "the redeliver-all confirmation");
  await page.getByRole("alertdialog").getByRole("button", { name: "Send them all again" }).click();
  await expect(page.getByTestId("qcms-redeliver-summary")).toHaveText(
    "1 delivery will be sent on the next round.",
  );
  await expect
    .poll(() => activeElementId(page), {
      message: "focus after redelivering the rest of the queue",
      timeout: 5_000,
    })
    .toBe("qcms-dead-letters-heading");

  await deliverer.pass();
  await page.goto(`/operations/forms/${pub.formId}/webhooks`);
  await expect(deliveries.locator('[data-status="delivered"]')).toHaveCount(2);
  await expectNoViolations(page, "the delivery dashboard with a delivered delivery");

  await page.goto("/webhooks");
  await expect(page.getByTestId("qcms-dead-letters-empty")).toBeVisible();
  await expectNoViolations(page, "the dead-letter queue");
}
