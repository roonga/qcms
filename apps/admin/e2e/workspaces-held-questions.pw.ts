import type { Locator, Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { card } from "./support/agent-card.js";
import { enrollNewAdmin, fillStable } from "./support/flow.js";
import { waitForHydration } from "./support/hydration.js";
import { createWorkspace } from "./support/workspaces.js";

/* Named to sort after the workspace specs: it adds a workspace, and with two a question create
   that names none is refused, which is the case this proves the held card never meets. */
test.describe.configure({ mode: "serial" });

const EMAIL = uniqueAdminEmail("held2ws");
const RUN = Date.now().toString(36).slice(-5);
const NEEDLE = "accident";

async function say(page: Page, message: string): Promise<void> {
  await fillStable(page.getByTestId("qcms-assistant-composer"), message);
  await page.getByTestId("qcms-assistant-send").locator("button").click();
}

async function toReview(dialog: Locator): Promise<void> {
  const next = dialog.getByRole("button", { name: "Next" });
  while ((await next.count()) > 0 && (await next.isEnabled())) await next.click();
}

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
});

test("saves held questions into the form's workspace while the switcher names another", async ({
  page,
  context,
}) => {
  test.setTimeout(600_000);
  await enrollNewAdmin(page, EMAIL);
  await page.setViewportSize({ width: 1280, height: 900 });
  const word = `w${RUN}`;
  const build = `/forms/frm_fake_new_${word}/build`;

  await page.goto("/forms/new/build");
  await waitForHydration(page);
  await say(page, `#qcms-fake:propose-form-create a form #qcms-fake-new:${word}`);
  await expect(card(page)).toBeVisible({ timeout: 30_000 });
  await Promise.all([
    page.waitForURL(new RegExp(`${build}$`, "u"), { timeout: 60_000 }),
    card(page)
      .getByRole("button", { name: /^Confirm/u })
      .click(),
  ]);
  await waitForHydration(page);
  await say(page, `#qcms-fake:builder-first-edits start it #qcms-fake-search:${NEEDLE}`);
  await expect(page.locator("[data-testid='qcms-builder-edit'][data-state='applied']")).toHaveCount(
    3,
    { timeout: 60_000 },
  );

  const finance = await createWorkspace(`Finance ${RUN}`, `finance-${RUN}`, EMAIL);
  await context.addCookies([
    {
      name: "qcms-shell-workspace",
      value: finance.workspaceId,
      url: new URL(page.url()).origin,
    },
  ]);
  await page.goto(build);
  await waitForHydration(page);

  await say(page, `#qcms-fake:builder-held two questions #qcms-fake-new:q${RUN}`);
  await expect(page.getByTestId("qcms-builder-held-row")).toHaveCount(2, { timeout: 60_000 });
  await page
    .getByTestId("qcms-builder-savebar")
    .getByRole("button", { name: "Save 2 questions to the library" })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Save 2 questions", { timeout: 30_000 });
  await toReview(dialog);
  await dialog.getByRole("button", { name: /^Confirm/u }).click();
  await expect(dialog).toContainText("Done", { timeout: 60_000 });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("qcms-builder-savebar")).toHaveCount(0, { timeout: 60_000 });
  await expect(page.locator("[data-testid='qcms-builder-edit'][data-state='applied']")).toHaveCount(
    2,
    { timeout: 60_000 },
  );
});
