import { randomBytes } from "node:crypto";

import type { BrowserContext, Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { enrollNewAdmin, fillStable } from "./support/flow.js";
import { field } from "./support/forms.js";
import { waitForHydration } from "./support/hydration.js";
import { createLibraryRows, createWorkspace, grantInWorkspace } from "./support/workspaces.js";
import { t } from "../lib/i18n/index.js";

// Named `workspace-*` because it adds a workspace, which no earlier spec may meet. Its rows
// live there, so no other spec's list gains a page.

const ROWS = 55;

interface Library {
  readonly prefix: string;
  readonly workspaceId: string;
}

async function library(label: string): Promise<{ email: string; lib: Library }> {
  const run = `${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
  const email = uniqueAdminEmail(label);
  await createTestAdmin(email, { grants: [], owner: false });
  const { workspaceId } = await createWorkspace(`Paging ${run}`, `paging-${run}`, email);
  await grantInWorkspace(email, workspaceId, {
    grants: ["forms.editor", "forms.publisher"],
    owner: true,
  });
  const prefix = `pg${run}`;
  await createLibraryRows(workspaceId, prefix, ROWS);
  return { email, lib: { prefix, workspaceId } };
}

async function enter(page: Page, context: BrowserContext, email: string, lib: Library) {
  await enrollNewAdmin(page, email);
  await context.addCookies([
    { name: "qcms-shell-workspace", value: lib.workspaceId, url: new URL(page.url()).origin },
  ]);
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await waitForHydration(page);
}

for (const list of ["forms", "questions"] as const) {
  const pager = `qcms-${list}-paging`;
  const total = `qcms-${list}-total`;
  const firstCell = (page: Page) => page.locator("tbody tr").first();

  test(`the ${list} list pages through its rows and names the total`, async ({ page, context }) => {
    test.setTimeout(240_000);
    const { email, lib } = await library(`${list}paging`);
    await enter(page, context, email, lib);
    await page.setViewportSize({ width: 1280, height: 900 });

    await open(page, `/${list}?q=${lib.prefix}`);
    await expect(page.getByTestId(total)).toHaveText(`${String(ROWS)} ${list}`);
    await expect(page.locator("tbody tr")).toHaveCount(50);
    await expect(firstCell(page)).toContainText(`${lib.prefix}-001`);
    await expect(page.getByTestId(pager)).toContainText(t("paging.pageOf", { page: 1, pages: 2 }));
    await expect(
      page.getByTestId(pager).getByRole("link", { name: t("paging.previous") }),
    ).toHaveCount(0);

    await page
      .getByTestId(pager)
      .getByRole("link", { name: t("paging.next") })
      .click();
    await expect(page).toHaveURL(new RegExp(`[?&]page=2`, "u"));
    await expect(page).toHaveURL(new RegExp(`[?&]q=${lib.prefix}`, "u"));
    await expect(page.locator("tbody tr")).toHaveCount(ROWS - 50);
    await expect(page.getByTestId(pager)).toContainText(t("paging.pageOf", { page: 2, pages: 2 }));
    await expect(page.getByTestId(pager).getByRole("link", { name: t("paging.next") })).toHaveCount(
      0,
    );

    await page
      .getByTestId(pager)
      .getByRole("link", { name: t("paging.previous") })
      .click();
    await expect(page.locator("tbody tr")).toHaveCount(50);
    await expect(page.getByTestId(pager)).toContainText(t("paging.pageOf", { page: 1, pages: 2 }));
  });

  test(`a filter change on the ${list} list returns to page one`, async ({ page, context }) => {
    test.setTimeout(240_000);
    const { email, lib } = await library(`${list}filter`);
    await enter(page, context, email, lib);
    await page.setViewportSize({ width: 1280, height: 900 });

    await open(page, `/${list}?q=${lib.prefix}&page=2`);
    await expect(page.getByTestId(pager)).toContainText(t("paging.pageOf", { page: 2, pages: 2 }));

    const narrowed = `${lib.prefix}-05`;
    await fillStable(field(page, "Search"), narrowed);
    await page.getByRole("button", { name: t("filters.apply") }).click();

    await expect(page).toHaveURL(new RegExp(`[?&]q=${narrowed}`, "u"));
    await expect(page).not.toHaveURL(/[?&]page=/u);
    await expect(page.getByTestId(total)).toHaveText(`6 ${list}`);
    await expect(page.locator("tbody tr")).toHaveCount(6);
    await expect(page.getByTestId(pager)).toHaveCount(0);
  });

  test(`a page past the end of the ${list} list shows the last page`, async ({ page, context }) => {
    test.setTimeout(240_000);
    const { email, lib } = await library(`${list}past`);
    await enter(page, context, email, lib);
    await page.setViewportSize({ width: 375, height: 812 });

    await open(page, `/${list}?q=${lib.prefix}&page=9`);
    await expect(page.getByTestId(total)).toHaveText(`${String(ROWS)} ${list}`);
    await expect(page.locator("tbody tr")).toHaveCount(ROWS - 50);
    const nav = page.getByTestId(pager);
    await expect(nav).toContainText(t("paging.pageOf", { page: 2, pages: 2 }));
    await expect(nav.getByRole("link", { name: t("paging.previous") })).toBeVisible();
    const box = await nav.boundingBox();
    expect(box, "the pager is laid out").not.toBeNull();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(375);
  });
}
