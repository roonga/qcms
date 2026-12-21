import AxeBuilder from "@axe-core/playwright";
import type { BrowserContext, Locator, Page } from "@playwright/test";
import { settleTransitions } from "@roonga/qcms-e2e-support/animations";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { card } from "./support/agent-card.js";
import { enrollNewAdmin, fillStable, signInWithTotp } from "./support/flow.js";
import { waitForHydration } from "./support/hydration.js";
import { createFormWithStep, createWorkspace, grantInWorkspace } from "./support/workspaces.js";
import { t } from "../lib/i18n/en.js";

/* Named workspace-* because it adds workspaces, which no earlier spec may meet. The journey runs in
   one of its own, so its audit rows stay out of the shared workspace, and saves while the switcher
   names the other, which is where a question create naming no workspace would be refused. */
test.describe.configure({ mode: "serial" });

const EMAIL = uniqueAdminEmail("held122");
const RUN = Date.now().toString(36);
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const MODES: readonly (readonly string[])[] = [[], ["dark"], ["hc"], ["dark", "hc"]];

let totpSecret = "";
let build = "";
const word = `hd${RUN.slice(-5)}`;
let journey = "";
let elsewhere = "";

async function axeInEveryMode(page: Page, where: string): Promise<void> {
  for (const classes of MODES) {
    await page.evaluate((root) => {
      for (const name of ["light", "dark", "hc"]) document.documentElement.classList.remove(name);
      for (const name of root) document.documentElement.classList.add(name);
    }, classes as string[]);
    await settleTransitions(page);
    const results = await new AxeBuilder({ page })
      .exclude("nextjs-portal")
      .options({ runOnly: { type: "tag", values: TAGS } })
      .analyze();
    expect(results.violations, `axe on ${where} in [${classes.join(" ")}]`).toEqual([]);
  }
  await page.evaluate(() => {
    document.documentElement.classList.remove("dark", "hc");
  });
}

async function say(page: Page, message: string): Promise<void> {
  await fillStable(page.getByTestId("qcms-assistant-composer"), message);
  await page.getByTestId("qcms-assistant-send").locator("button").click();
}

function rows(page: Page): Locator {
  return page.getByTestId("qcms-builder-held-row");
}

function heldCard(page: Page): Locator {
  return page.getByTestId("qcms-builder-held");
}

/** An action card the conversation put up, which the held proposal's own card is not. */
function actionCard(page: Page): Locator {
  return card(page).and(page.locator(":not(.qcms-builder-held)"));
}

function markers(page: Page): Locator {
  return page.getByTestId("qcms-builder-proposed-marker");
}

function heldDialog(page: Page): Locator {
  return page.getByTestId("qcms-builder-held-dialog");
}

/** The card dialog pages through its steps first; Confirm and Cancel sit on the review page. */
async function toReview(dialog: Locator): Promise<void> {
  const next = dialog.getByRole("button", { name: "Next" });
  while ((await next.count()) > 0 && (await next.isEnabled())) await next.click();
}

async function inWorkspace(context: BrowserContext, page: Page, workspaceId: string) {
  await context.addCookies([
    { name: "qcms-shell-workspace", value: workspaceId, url: new URL(page.url()).origin },
  ]);
}

async function libraryHas(page: Page, questionId: string): Promise<boolean> {
  const response = await page.request.get(`/questions/${questionId}`);
  return response.status() === 200;
}

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
  journey = (await createWorkspace(`Held ${RUN}`, `held-${RUN}`, EMAIL)).workspaceId;
  await grantInWorkspace(EMAIL, journey, {
    grants: ["forms.editor", "forms.publisher"],
    owner: true,
  });
  const formId = await createFormWithStep(journey, "held-" + word);
  build = `/forms/${formId}/build`;
  elsewhere = (await createWorkspace(`Finance ${RUN}`, `finance-${RUN}`, EMAIL)).workspaceId;
});

/* One test, because the hold lives in this tab's storage: a fresh page would start without it. */
test("holds three questions on one card, asks before leaving, then saves them", async ({
  page,
  context,
}) => {
  test.setTimeout(600_000);
  totpSecret = await enrollNewAdmin(page, EMAIL);
  await page.setViewportSize({ width: 1280, height: 900 });
  // The switcher names another workspace for the turn and the save: the questions land in the form's own.
  await inWorkspace(context, page, elsewhere);
  await page.goto(build);
  await waitForHydration(page);

  await say(page, `#qcms-fake:builder-held three questions #qcms-fake-new:${word}`);
  await expect(rows(page)).toHaveCount(3, { timeout: 60_000 });
  await expect(actionCard(page)).toHaveCount(0);
  await expect(heldCard(page)).toContainText(t("builder.held.card.note"));
  await expect(heldCard(page)).toContainText(
    "Add 3 questions to the question library and place them",
  );
  await expect(markers(page)).toHaveCount(3, { timeout: 30_000 });
  await expect(markers(page).first()).toContainText(t("builder.held.badge"));
  expect(await libraryHas(page, `q_fake_new_${word}_1`), "nothing is in the library").toBe(false);
  await axeInEveryMode(page, "the held card and the markers");

  // Asking again replaces the hold: the preview follows and still nothing is saved.
  await say(page, "#qcms-fake:builder-held three again, reword the first");
  await expect(rows(page).first()).toContainText("Reworded by the assistant", { timeout: 60_000 });
  await expect(actionCard(page)).toHaveCount(0);
  expect(await libraryHas(page, `q_fake_new_${word}_1`)).toBe(false);

  // The hold lives in this tab: a reload keeps it and a second tab never sees it.
  await page.reload();
  await waitForHydration(page);
  await expect(rows(page)).toHaveCount(3);
  const other = await context.newPage();
  await other.goto(build);
  await waitForHydration(other);
  await expect(other.getByTestId("qcms-builder-preview-step")).toBeVisible({ timeout: 60_000 });
  await expect(other.getByTestId("qcms-builder-held")).toHaveCount(0);
  await other.close();

  await page.getByTestId("qcms-builder-publish").click();
  await expect(heldDialog(page)).toContainText(t("builder.held.publish.body"));
  await axeInEveryMode(page, "the publish question");
  await heldDialog(page)
    .getByRole("button", { name: t("builder.held.cancel") })
    .click();
  await expect(heldDialog(page)).toHaveCount(0);
  expect(page.url()).toContain(build);

  const editByHand = page
    .getByTestId("qcms-form-mode-switch")
    .getByRole("link", { name: t("forms.mode.hand") });
  await editByHand.click();
  await expect(heldDialog(page)).toContainText(t("builder.held.leave.body"));
  await page.keyboard.press("Escape");
  await expect(heldDialog(page)).toHaveCount(0);
  expect(page.url()).toContain(build);

  await editByHand.click();
  await expect(heldDialog(page)).toContainText(t("builder.held.leave.body"));
  await axeInEveryMode(page, "the leave question");
  await Promise.all([
    page.waitForURL(/\/forms\/[^/]+$/u),
    heldDialog(page)
      .getByRole("button", { name: t("builder.held.keep") })
      .click(),
  ]);
  await waitForHydration(page);
  await page.goto(build);
  await waitForHydration(page);
  await expect(rows(page)).toHaveCount(3);

  // The hold is the account's and the form's, so a switcher change keeps it.
  await inWorkspace(context, page, journey);
  await page.reload();
  await waitForHydration(page);
  await expect(rows(page)).toHaveCount(3);
  await inWorkspace(context, page, elsewhere);
  await page.reload();
  await waitForHydration(page);
  await expect(rows(page)).toHaveCount(3);

  // Review opens the API's own card for the same steps; confirming there saves all three.
  await heldCard(page).getByTestId("qcms-builder-held-review").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Add 3 questions to the question library", {
    timeout: 30_000,
  });
  await axeInEveryMode(page, "the save card");
  expect(await libraryHas(page, `q_fake_new_${word}_1`)).toBe(false);
  await toReview(dialog);
  await dialog.getByRole("button", { name: /^Confirm/u }).click();
  await expect(dialog).toContainText("Done", { timeout: 60_000 });
  await page.keyboard.press("Escape");
  await expect(heldCard(page)).toHaveCount(0, { timeout: 60_000 });
  await expect(page.locator("[data-testid='qcms-builder-edit'][data-state='applied']")).toHaveCount(
    3,
    { timeout: 60_000 },
  );
  for (const n of [1, 2, 3]) {
    expect(await libraryHas(page, `q_fake_new_${word}_${String(n)}`), `question ${String(n)}`).toBe(
      true,
    );
  }
  await expect(markers(page)).toHaveCount(0);

  const last = page.getByTestId("qcms-builder-edit").last();
  const undo = last.getByRole("button", { name: /^Undo/u });
  await expect(undo).toHaveAccessibleName(new RegExp(t("builder.edit.op.questionAdded"), "u"));
  await undo.click();
  await expect(last).toHaveAttribute("data-state", "undone", { timeout: 30_000 });
});

test("Cancel on the held card takes a fresh hold away and leaves nothing behind", async ({
  page,
  context,
}) => {
  test.setTimeout(300_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.setViewportSize({ width: 1280, height: 900 });
  await inWorkspace(context, page, journey);
  await page.goto(build);
  await waitForHydration(page);
  const other = `gn${RUN.slice(-5)}`;
  await say(page, `#qcms-fake:builder-held two more #qcms-fake-new:${other}`);
  await expect(rows(page)).toHaveCount(2, { timeout: 60_000 });
  await heldCard(page)
    .getByRole("button", { name: t("agent.card.cancel") })
    .click();
  await expect(rows(page)).toHaveCount(0);
  await expect(heldCard(page)).toHaveCount(0);
  await expect(markers(page)).toHaveCount(0);
  expect(await libraryHas(page, `q_fake_new_${other}_1`)).toBe(false);
});
