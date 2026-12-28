import { expect, type Locator, type Page } from "@playwright/test";

import { test } from "../../portal/e2e/support/gates.js";
import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { workerAdmin } from "./support/flow.js";
import {
  TestConsumer,
  deactivateExistingWebhooks,
  deadUrl,
  openDeliverer,
  openEraseDialog,
  openResponses,
  openWebhooks,
  reviseAnswer,
  startSession,
  submitResponse,
  submitSession,
} from "./support/ops.js";
import { t } from "../lib/i18n/index.js";

const SLUG = "auto";
const FORM_ID = "frm_auto_quote";
const ACCIDENT = "q_at_fault_accident";
const COUNT = "q_accident_count";

const EMAIL = uniqueAdminEmail("ops");
// The erasure log and the dead-letter queue are installation-wide, so a Site administrator reads them.
const SITE_ADMIN = uniqueAdminEmail("ops-site");
const VIEWER = uniqueAdminEmail("ops-viewer");
const admin = workerAdmin(EMAIL);
const siteAdmin = workerAdmin(SITE_ADMIN);
const viewer = workerAdmin(VIEWER, /\/operations$/u);

let erasable = "";
// The erasure chain takes its own session, so the browse test still finds `erasable` after it.
let toErase = "";

let revised = "";
// Deactivated endpoints remain listed to preserve delivery history; scope row actions to this spec's webhook id.
let opsWebhookId = "";

async function collectResponses(): Promise<void> {
  if (revised !== "") return;
  erasable = await submitResponse(SLUG, [
    [ACCIDENT, true],
    [COUNT, 1],
  ]);
  toErase = await submitResponse(SLUG, [
    [ACCIDENT, true],
    [COUNT, 1],
  ]);
  const session = await startSession(SLUG);
  await reviseAnswer(session, ACCIDENT, true);
  await reviseAnswer(session, COUNT, 2);
  await reviseAnswer(session, COUNT, 3);
  await submitSession(session);
  revised = session.sessionId;
  await submitResponse(SLUG, [[ACCIDENT, false]]);
}

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
  await createTestAdmin(SITE_ADMIN, { siteAdministrator: true });
  await createTestAdmin(VIEWER, { grants: ["responses.viewer"], owner: false });
});

test.describe("admin operations: responses, erasure, webhooks", () => {
  test("an operator browses the responses a form collected", async ({ page }) => {
    await admin.signIn(page);
    await collectResponses();

    await openResponses(page, FORM_ID);

    const table = page.getByTestId("qcms-responses-table");
    await expect(table).toBeVisible();
    for (const sessionId of [erasable, revised]) {
      await expect(table.locator(`[data-session-id="${sessionId}"]`)).toBeVisible();
    }

    await expect(page.getByTestId("qcms-responses-total")).toContainText(/^\d{1,6} responses$/);
  });

  test("filters narrow the list, and an empty result says which kind of empty it is", async ({
    page,
  }) => {
    await admin.signIn(page);
    await collectResponses();
    await openResponses(page, FORM_ID);

    await page.goto(`/operations/forms/${FORM_ID}/responses?from=2020-01-01&to=2020-01-02`);
    await expect(page.getByTestId("qcms-responses-empty")).toHaveText(
      "No responses match these filters.",
    );

    await page.goto(`/operations/forms/${FORM_ID}/responses`);
    await expect(page.getByTestId("qcms-responses-table")).toBeVisible();

    await page.goto(`/operations/forms/${FORM_ID}/responses?flagged=true`);
    await expect(
      page.getByRole("button", { name: /Flagged$/ }),
      "the toolbar shows the filter the server applied",
    ).toContainText("Flagged only");
    await page.goBack();
    await expect(page.getByRole("button", { name: /Flagged$/ })).toContainText("Any");
  });

  test("the ledger timeline matches the append-only history for a revised session", async ({
    page,
  }) => {
    await admin.signIn(page);
    await collectResponses();
    await page.goto(`/operations/forms/${FORM_ID}/responses/${revised}`);
    await expect(page.getByTestId("qcms-response-detail")).toBeVisible();

    const entries = page.getByTestId("qcms-ledger").locator("li");
    await expect(entries).toHaveCount(3);
    await expect(entries.nth(0)).toHaveAttribute("data-question-id", ACCIDENT);
    await expect(entries.nth(1)).toHaveAttribute("data-question-id", COUNT);
    await expect(entries.nth(2)).toHaveAttribute("data-question-id", COUNT);
    await expect(entries.nth(1)).toContainText("2");
    await expect(entries.nth(2)).toContainText("3");

    const answers = page.getByTestId("qcms-locked-answers");
    await expect(answers.locator(`[data-question-id="${COUNT}"]`)).toBeVisible();
    await expect(answers).toContainText("3");

    await expect(page.getByTestId("qcms-content-hash")).not.toBeEmpty();

    await expect(answers.locator(`dt[data-question-id="${ACCIDENT}"]`)).not.toHaveText(ACCIDENT);
    const accident = answers.locator(`dt[data-question-id="${ACCIDENT}"] + dd`);
    await expect(accident, "a yes/no answer reads in the version's words").not.toHaveText("true");
    await expect(accident).not.toBeEmpty();
  });

  test("the detail route is headed by the response, with the form left to the rail", async ({
    page,
  }) => {
    await admin.signIn(page);
    await collectResponses();

    await page.goto(`/operations/forms/${FORM_ID}/responses/${revised}`);
    await expect(page.getByTestId("qcms-response-detail")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Response ${revised}`);

    const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
    await expect(crumbs.getByRole("link", { name: "Responses", exact: true })).toBeVisible();
    await expect(crumbs.locator('[aria-current="page"]')).toHaveText(revised);
    const rail = page.getByTestId("qcms-operations-rail");
    await expect(rail.locator("summary.qcms-rail__summary")).not.toBeEmpty();
    await expect(
      rail.locator('[data-rail-item="section:forms"]'),
      "the rail marks the Forms row these responses were reached through",
    ).toHaveAttribute("aria-current", "page");

    await expect(page.getByRole("heading", { name: `Response ${revised}` })).toHaveCount(1);

    await page.goto(`/forms/${FORM_ID}`);
    await expect(page.locator("h1").first()).toHaveText("Form details");
    await expect(page.locator("h1").first(), "and not the form's name").not.toHaveText(SLUG);
  });

  test("a CSV export downloads with the environment and the version in its name", async ({
    page,
  }) => {
    await admin.signIn(page);
    await collectResponses();
    await openResponses(page, FORM_ID);

    await page.getByRole("button", { name: "Export", exact: true }).click();
    const dialog = page.getByTestId("qcms-export-dialog");
    await expect(dialog).toBeVisible();

    await expect(dialog.getByRole("button", { name: "Download" })).toBeDisabled();
    await expect(dialog).toContainText("so choose a version");

    const emptyNote = dialog.getByTestId("qcms-export-empty-note");
    await expect(emptyNote).toContainText("only its header row");
    await dialog.getByRole("button", { name: /Format$/ }).click();
    await page.getByRole("option", { name: "JSON", exact: true }).click();
    await expect(emptyNote).toContainText("an empty list");
    await expect(emptyNote).not.toContainText("header row");
    await dialog.getByRole("button", { name: /Format$/ }).click();
    await page.getByRole("option", { name: "CSV", exact: true }).click();
    await expect(emptyNote).toContainText("only its header row");

    await dialog.getByRole("button", { name: /Version$/ }).click();
    await page.getByRole("option", { name: "v1", exact: true }).click();

    const shapeControl = dialog.getByRole("button", { name: /CSV layout$/ });
    await expect(dialog).toContainText(
      "they stay the same when a later version allows more entries",
    );
    await shapeControl.click();
    await page
      .getByRole("option", { name: "Repeating groups in numbered columns", exact: true })
      .click();
    await expect(dialog).toContainText("Export the same version each time");
    await shapeControl.click();
    await page
      .getByRole("option", { name: "Repeating groups in separate files (default)", exact: true })
      .click();

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      dialog.getByTestId("qcms-export-download").click(),
    ]);

    expect(download.suggestedFilename()).toBe(`${FORM_ID}-prod-v1-responses.csv`);

    const path = await download.path();
    const { readFileSync } = await import("node:fs");
    const bytes = readFileSync(path);
    expect(bytes[0], "the export keeps the API's UTF-8 BOM").toBe(0xef);
    const text = bytes.toString("utf8");
    expect(text).toContain("session_id");
    expect(text).toContain(ACCIDENT);
    expect(text).toContain(revised);
  });

  test("a page selection is erased in one act behind the typed identifier (issue #1386)", async ({
    page,
  }) => {
    const first = await submitResponse(SLUG, [[ACCIDENT, false]]);
    const second = await submitResponse(SLUG, [[ACCIDENT, false]]);
    await admin.signIn(page);
    await openResponses(page, FORM_ID);

    const table = page.getByTestId("qcms-responses-table");
    for (const sessionId of [first, second]) {
      await table.getByRole("checkbox", { name: `Select ${sessionId}` }).check();
    }
    await expect(page.getByTestId("qcms-bulk-erase-bar")).toContainText("2 responses selected");
    await page.getByRole("button", { name: "Erase responses…" }).click();

    const dialog = page.getByTestId("qcms-bulk-erase-dialog");
    const confirm = dialog.getByRole("button", { name: /^Erase 2 responses permanently/u });
    await expect(confirm).toBeDisabled();
    const typed = dialog.getByRole("textbox", { name: /Type the form's short name/u });
    await typed.fill("not the identifier");
    await expect(confirm).toBeDisabled();
    await typed.fill(SLUG);
    await confirm.click();

    await expect(page.getByTestId("qcms-bulk-erase-done")).toHaveText("2 responses were erased.");
    await expect(
      page.locator(":focus").getByTestId("qcms-bulk-erase-done"),
      "focus lands on the outcome, not the body",
    ).toHaveCount(1);
    for (const sessionId of [first, second]) {
      await expect(table.locator(`[data-session-id="${sessionId}"]`)).toHaveCount(0);
    }
  });

  test("a response viewer is offered no selection to erase", async ({ page }) => {
    await viewer.signIn(page);
    await openResponses(page, FORM_ID);
    await expect(page.getByTestId("qcms-responses-table")).toBeVisible();
    await expect(page.getByRole("checkbox", { name: /^Select / })).toHaveCount(0);
  });

  test.describe("an erasure the later queues and webhooks read", () => {
    test.describe.configure({ mode: "serial" });

    test("erasing a response is blocked behind a typed confirmation, and is irreversible", async ({
      page,
      browserGuard,
    }) => {
      // Declare only the expected nonexistent-session 404 so other admin errors still fail the console gate.
      browserGuard.expectRequestFailure({ status: 404, url: /\/responses\/ses_neverexisted$/ });
      await admin.signIn(page);
      await collectResponses();
      await page.goto(`/operations/forms/${FORM_ID}/responses/${toErase}`);
      await expect(page.getByTestId("qcms-response-detail")).toBeVisible();

      await openEraseDialog(page);
      const dialog = page.getByTestId("qcms-erase-dialog");
      await expect(dialog).toBeVisible();

      await expect(dialog).toContainText("This cannot be undone");
      await expect(dialog).toContainText("An erasure record stays");

      await expect(dialog).toContainText(
        "Anything already sent to a webhook stays with the receiving system",
      );
      await expect(dialog).toContainText("which is responsible for erasing its own copy");
      await expect(dialog).toContainText("Anything not sent yet is cancelled and never sent");
      await expect(dialog).toContainText("QCMS's own queued copy of the answers");
      await expect(dialog).toContainText("is removed");
      const confirm = dialog.getByRole("button", { name: "Erase permanently from Production" });
      await expect(confirm).toBeDisabled();
      await expect(dialog.getByTestId("qcms-erase-token").locator("mark")).toHaveText(
        toErase.slice(-8),
      );
      await dialog.getByRole("textbox", { name: /Type the last 8 characters/ }).fill(toErase);
      await expect(confirm, "the whole id is not the token").toBeDisabled();

      await dialog.getByRole("textbox", { name: /Type the last 8 characters/ }).fill("not-the-id");
      await expect(confirm).toBeDisabled();
      await dialog
        .getByRole("textbox", { name: /Type the last 8 characters/ })
        .fill(toErase.slice(-8));
      await expect(confirm).toBeEnabled();
      await confirm.click();

      const tombstone = page.getByTestId("qcms-tombstone");
      await expect(tombstone).toBeVisible();
      await expect(tombstone).toContainText(toErase);

      await expect(page.getByTestId("qcms-tombstone-reason")).toHaveText(
        "Request from the respondent",
      );

      await expect(page.getByTestId("qcms-locked-answers")).toBeHidden();

      await expect
        .poll(async () => headingOutline(page), {
          message: "the in-place tombstone's heading outline",
        })
        .toEqual([`h1: Response ${toErase}`, "h2: Erased"]);

      await openResponses(page, FORM_ID);
      await expect(
        page.getByTestId("qcms-responses-table").locator(`[data-session-id="${toErase}"]`),
      ).toHaveCount(0);

      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page
          .goto(`/operations/forms/${FORM_ID}/export?format=csv&version=1&env=prod`)
          .catch(() => undefined),
      ]);
      const { readFileSync } = await import("node:fs");
      const exported = readFileSync(await download.path()).toString("utf8");
      expect(exported, "an erased session must not be exportable").not.toContain(toErase);
      expect(exported, "the surviving responses are still exported").toContain(revised);

      await page.goto(`/operations/forms/${FORM_ID}/responses/${toErase}`);
      await expect(page.getByTestId("qcms-tombstone")).toContainText(toErase);
      await expect(page.getByTestId("qcms-locked-answers")).toHaveCount(0);

      await expect
        .poll(async () => headingOutline(page), {
          message: "the tombstone route's heading outline, opened cold",
        })
        .toEqual([`h1: Response ${toErase}`, "h2: Erased"]);

      const unknown = await page.goto(`/operations/forms/${FORM_ID}/responses/ses_neverexisted`);
      expect(unknown?.status()).toBe(404);
    });

    test("a response viewer who reopens an erased response sees its tombstone", async ({
      page,
    }) => {
      await viewer.signIn(page);
      await page.goto(`/operations/forms/${FORM_ID}/responses/${toErase}`);
      await expect(page.getByTestId("qcms-tombstone")).toContainText(toErase);
      await expect(page.getByTestId("qcms-tombstone-reason")).toHaveText(
        "Request from the respondent",
      );
      await expect(page.getByTestId("qcms-locked-answers")).toHaveCount(0);
    });

    test("the erasure log lists the tombstone for a Site administrator", async ({ page }) => {
      await siteAdmin.signIn(page);
      await page.goto("/responses/erasures");
      const logged = page
        .getByTestId("qcms-erasures-table")
        .locator(`[data-session-id="${toErase}"]`);
      await expect(logged).toBeVisible();
      await expect(logged, "the log reads as evidence, not as a database dump").toContainText(
        "Request from the respondent",
      );
      await expect(logged.getByTestId("qcms-queue-form"), "the row names its form").toHaveText(
        SLUG,
      );
    });

    test("a poisoned webhook target dead-letters, and redelivers once the URL is fixed", async ({
      page,
    }) => {
      await siteAdmin.signIn(page);

      const consumer = new TestConsumer();
      await consumer.start();
      const deliverer = openDeliverer();
      try {
        await deactivateExistingWebhooks(page, FORM_ID);

        await expect(page.getByTestId("qcms-webhook-config")).toContainText(
          t("ops.webhooks.intro"),
        );
        const broken = await deadUrl();
        await page.getByRole("button", { name: "Add webhook" }).click();
        const create = page.getByTestId("qcms-webhook-url-dialog");
        await create.getByRole("textbox", { name: "Webhook address" }).fill(broken);
        await create.getByRole("button", { name: "Save webhook" }).click();

        const secretPanel = page.getByTestId("qcms-webhook-secret");
        await expect(secretPanel).toBeVisible();
        await expect(secretPanel).toContainText("only time this secret is shown");
        const secret = (await page.getByTestId("qcms-webhook-secret-value").textContent()) ?? "";
        expect(secret.length, "a secret was revealed").toBeGreaterThan(0);
        await page.getByRole("button", { name: "I have copied it" }).click();

        opsWebhookId =
          (await page
            .getByTestId("qcms-webhooks-table")
            .locator("tr")
            .filter({ hasText: broken })
            .getAttribute("data-webhook-id")) ?? "";
        expect(opsWebhookId, "the created endpoint owns a row").toMatch(/^whk_/u);

        await page.reload();
        await expect(page.getByTestId("qcms-webhooks-table")).toContainText(
          "Saved, cannot be shown",
        );
        expect(await page.content()).not.toContain(secret);

        // Rows an earlier run of this test left on the form are not this run's deliveries.
        const deliveries = page.getByTestId("qcms-deliveries-table");
        const earlier = await deliveries
          .locator("tbody tr[data-delivery-id]")
          .evaluateAll((found) => found.map((row) => row.getAttribute("data-delivery-id") ?? ""));
        const notEarlier = earlier.map((id) => `:not([data-delivery-id="${id}"])`).join("");
        const rows = deliveries.locator(`tbody tr[data-delivery-id]${notEarlier}`);
        const withStatus = (status: string): Locator =>
          deliveries.locator(`tbody tr[data-delivery-id][data-status="${status}"]${notEarlier}`);
        const dead = withStatus("deadLettered");

        // Drain all queued events: submissions made before endpoint creation fan out too, so counts are not fixed.
        const stuck = await submitResponse(SLUG, [[ACCIDENT, false]]);
        expect(stuck).toMatch(/^ses_/);
        await deliverer.drive(11);

        await openWebhooks(page, FORM_ID);
        const deadCount = await dead.count();
        expect(deadCount, "the broken target dead-lettered every delivery").toBeGreaterThan(0);
        await expect(rows).toHaveCount(deadCount);

        expect(
          await danglingAriaControls(page),
          "no collapsed row names a detail panel that is not in the document",
        ).toEqual([]);

        const openedRow = dead.first();
        await openedRow.getByRole("button", { name: /^Show request and response/ }).click();
        const panelId =
          (await openedRow
            .getByRole("button", { name: /^Hide request and response/ })
            .getAttribute("aria-controls")) ?? "";
        expect(panelId, "the open row names its panel").toMatch(/^qcms-delivery-detail-/);
        const detail = page.locator(`#${panelId}`);
        await expect(detail.getByTestId("qcms-delivery-no-response")).toContainText(
          "network_error",
        );

        await expect(detail.getByTestId("qcms-delivery-headers")).toContainText("x-qcms-signature");
        await expect(detail.getByTestId("qcms-delivery-headers")).toContainText("v1=<masked>");
        expect(await detail.textContent()).not.toMatch(/v1=[0-9a-f]{64}/);

        const opened = openedRow.getByRole("button", { name: /^Hide request and response/ });
        await expect(opened).toHaveAttribute("aria-expanded", "true");
        await expect(detail).toBeVisible();
        expect(
          await danglingAriaControls(page),
          "and no other row names a panel that is not in the document",
        ).toEqual([]);

        expect(
          await detail.evaluate((element) => {
            const panelRow = element.closest("tr");
            const summaryRow = panelRow?.previousElementSibling ?? null;
            return {
              sameGroup: panelRow?.parentElement === summaryRow?.parentElement,
              summaryIsDeliveryRow: summaryRow?.hasAttribute("data-delivery-id") ?? false,
            };
          }),
          "the detail sits in a second row of the same row group",
        ).toEqual({ sameGroup: true, summaryIsDeliveryRow: true });

        await opened.click();
        await expect(
          openedRow.getByRole("button", { name: /^Show request and response/ }),
        ).toHaveAttribute("aria-expanded", "false");
        expect(
          await danglingAriaControls(page),
          "collapsing leaves nothing dangling either",
        ).toEqual([]);

        await page.goto("/webhooks");
        await expect(page.getByTestId("qcms-dead-letters-table").locator("tbody tr")).toHaveCount(
          deadCount,
        );
        await expect(page.getByTestId("qcms-dead-letter-error").first()).toHaveText(
          "network_error",
        );
        // Each row names its form, and the page is no longer a picker of every form.
        await expect(
          page
            .getByTestId("qcms-dead-letters-table")
            .locator("tbody tr")
            .first()
            .getByTestId("qcms-queue-form"),
        ).toHaveText(SLUG);
        await expect(page.locator(`a[href="/operations/forms/${FORM_ID}/webhooks"]`)).toHaveCount(
          0,
        );

        // Cover both erasure orders: before fan-out no delivery materialises; after dead-lettering the row is cancelled in place.
        const redactedEarly = await deliverer.outboxPayloadsForSession(toErase);
        expect(redactedEarly.length, "the erased session's event row survives").toBeGreaterThan(0);
        expect(
          redactedEarly[0],
          "but QCMS's own copy of the answers is gone from it",
        ).not.toHaveProperty("answers");
        expect(
          redactedEarly[0]?.["sessionId"],
          "the envelope stays, so the row is still the audit record of an event",
        ).toBe(toErase);
        expect(
          (await deliverer.cancelledDeliveries(toErase)).length +
            (await deliverer.erasedDeliveries()).filter((row) => row.sessionId === toErase).length,
          "a session erased before fan-out never gets a delivery row at all",
        ).toBe(0);

        await eraseResponse(page, stuck);

        const cancelled = await deliverer.cancelledDeliveries(stuck);
        expect(cancelled.length, "the dead-lettered delivery was cancelled").toBeGreaterThan(0);
        expect(cancelled[0]?.cancelledReason).toBe("session_erased");
        expect(
          (await deliverer.outboxPayloadsForSession(stuck))[0],
          "and its payload was redacted in the same transaction",
        ).not.toHaveProperty("answers");
        const cancelledCount = cancelled.length;

        await openWebhooks(page, FORM_ID);
        await webhookRow(page).getByRole("button", { name: "Change address" }).click();
        const retarget = page.getByTestId("qcms-webhook-url-dialog");
        await retarget.getByRole("textbox", { name: "Webhook address" }).fill(consumer.url());
        await retarget.getByRole("button", { name: "Save the address" }).click();
        await expect(webhookRow(page)).toContainText(consumer.url());

        await page.goto("/webhooks");
        const queue = page.getByTestId("qcms-dead-letters-table");

        const queueAfterErasure = deadCount - cancelledCount;
        await expect(
          queue.locator("tr[data-delivery-id]"),
          "the erased session's delivery left the queue",
        ).toHaveCount(queueAfterErasure);
        await queue
          .locator("tr[data-delivery-id]")
          .first()
          .getByRole("button", { name: /^Send response\.submitted to / })
          .click();

        await expect(page.getByTestId("qcms-redeliver-summary")).toHaveText(
          "1 delivery will be sent on the next round.",
        );

        await deliverer.pass();
        expect(consumer.received.length, "the fixed consumer received the delivery").toBe(1);
        expect(consumer.received[0]?.headers["x-qcms-signature"]).toMatch(/^v1=[0-9a-f]{64}$/);

        await openWebhooks(page, FORM_ID);
        const deliveredRow = withStatus("delivered");
        await expect(deliveredRow).toHaveCount(1);
        // Select the delivered row by status: creation order need not put the redelivered row first.
        await expect(deliveredRow.getByTestId("qcms-delivery-attempts")).toHaveText("0");

        await page.goto("/webhooks");
        const remaining = queueAfterErasure - 1;
        await page.getByRole("button", { name: "Send all again" }).click();
        await page
          .getByRole("alertdialog")
          .getByRole("button", { name: "Send them all again" })
          .click();
        // The backlog depends on earlier specs; derive singular or plural from the remaining count.
        await expect(page.getByTestId("qcms-redeliver-summary")).toHaveText(
          remaining === 1
            ? "1 delivery will be sent on the next round."
            : `${String(remaining)} deliveries will be sent on the next round.`,
        );

        await deliverer.pass();
        expect(consumer.received.length, "every queued redelivery reached the consumer").toBe(
          queueAfterErasure,
        );

        for (const request of consumer.received) {
          for (const erasedSession of [toErase, stuck]) {
            expect(
              request.body,
              "an erased respondent's answers must never reach a consumer",
            ).not.toContain(erasedSession);
          }
        }

        await openWebhooks(page, FORM_ID);
        const table = page.getByTestId("qcms-deliveries-table");
        await expect(withStatus("delivered")).toHaveCount(queueAfterErasure);
        await expect(
          withStatus("cancelled"),
          "the erased session's delivery is shown as cancelled, not dropped",
        ).toHaveCount(cancelledCount);
        await expect(
          table.locator('[data-status="deadLettered"]'),
          "and nothing is left dead-lettered",
        ).toHaveCount(0);

        const cancelledRow = table.locator(
          `tr[data-delivery-id="${cancelled[0]?.deliveryId ?? ""}"]`,
        );
        await cancelledRow.getByRole("button", { name: /^Show request and response/ }).click();
        await expect(page.getByTestId("qcms-delivery-cancelled")).toContainText(
          "the response was erased",
        );
      } finally {
        await deliverer.close();
        await consumer.stop();
      }
    });

    test("rotating a secret shows the new one once, and deactivating stops fan-out", async ({
      page,
    }) => {
      await admin.signIn(page);
      await openWebhooks(page, FORM_ID);

      await webhookRow(page).getByRole("button", { name: "Replace secret" }).click();
      const rotate = page.getByRole("alertdialog");
      await expect(rotate).toContainText("starts rejecting");
      await rotate.getByRole("button", { name: "Replace it" }).click();

      const rotated = (await page.getByTestId("qcms-webhook-secret-value").textContent()) ?? "";
      expect(rotated.length).toBeGreaterThan(0);
      await page.getByRole("button", { name: "I have copied it" }).click();
      await page.reload();
      expect(await page.content()).not.toContain(rotated);

      await webhookRow(page)
        .getByRole("button", { name: /^Deactivate /u })
        .click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Deactivate it" }).click();
      await expect(webhookRow(page)).toContainText("Inactive");
    });
  });
});

// Axe marks a collapsed disclosure's unresolved aria-controls incomplete, so assert IDREF resolution directly.
async function danglingAriaControls(page: Page): Promise<readonly string[]> {
  return page
    .getByTestId("qcms-delivery-dashboard")
    .evaluate((root) =>
      [...root.querySelectorAll("[aria-controls]")]
        .map((element) => element.getAttribute("aria-controls") ?? "")
        .filter((id) => id !== "" && root.ownerDocument.getElementById(id) === null),
    );
}

// Read visible headings only: the hidden JavaScript-required message carries another h1 on every page.
async function headingOutline(page: Page): Promise<readonly string[]> {
  return page
    .locator("h1:visible, h2:visible, h3:visible, h4:visible, h5:visible, h6:visible")
    .evaluateAll((nodes) =>
      nodes.map((node) => `${node.tagName.toLowerCase()}: ${(node.textContent ?? "").trim()}`),
    );
}

function webhookRow(page: Page) {
  return page.getByTestId("qcms-webhooks-table").locator(`tr[data-webhook-id="${opsWebhookId}"]`);
}

async function eraseResponse(page: Page, sessionId: string): Promise<void> {
  await page.goto(`/operations/forms/${FORM_ID}/responses/${sessionId}`);
  await openEraseDialog(page);
  const dialog = page.getByTestId("qcms-erase-dialog");
  await expect(dialog).toBeVisible();
  await dialog
    .getByRole("textbox", { name: /Type the last 8 characters/ })
    .fill(sessionId.slice(-8));
  await dialog.getByRole("button", { name: "Erase permanently" }).click();
  await expect(page.getByTestId("qcms-tombstone")).toBeVisible({ timeout: 30_000 });
}
