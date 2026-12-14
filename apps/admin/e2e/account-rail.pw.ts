import type { Locator, Page } from "@playwright/test";

import { expect, test } from "../../portal/e2e/support/gates.js";

import { t } from "../lib/i18n/en.js";
import { SETTINGS_SECTIONS } from "../lib/settings-sections.js";

import { createTestAdmin, uniqueAdminEmail } from "./support/admin-account.js";
import { enrollNewAdmin, signInWithTotp } from "./support/flow.js";

test.describe.configure({ mode: "serial" });

const EMAIL = uniqueAdminEmail("accountrail1479");

const SIDEBAR = 1024;

const PROSE_CAP = 640;

let totpSecret = "";

function railRow(page: Page, name: string): Locator {
  return page.getByTestId("qcms-account-rail").getByRole("link", { name, exact: true });
}

test.beforeAll(async () => {
  await createTestAdmin(EMAIL);
});

test("1479 puts the Account rail beside the column at --bp-sidebar, and above it below", async ({
  page,
}) => {
  test.setTimeout(600_000);
  totpSecret = await enrollNewAdmin(page, EMAIL);

  await page.setViewportSize({ width: SIDEBAR, height: 900 });
  await page.goto("/settings");
  await expect(page.getByTestId("qcms-account-rail")).toBeVisible();

  const at = await page.evaluate(() => {
    const rail = document.querySelector('[data-testid="qcms-account-rail"]');
    const main = document.querySelector("main#main-content");
    if (rail === null || main === null) throw new Error("the rail and the column must both exist");
    return {
      railWidth: rail.getBoundingClientRect().width,
      railRight: rail.getBoundingClientRect().right,
      mainLeft: main.getBoundingClientRect().left,
    };
  });
  expect(at.railWidth, "the 240px track every area rail takes").toBe(240);
  expect(at.railRight, "beside the content column, not inside it").toBeLessThanOrEqual(at.mainLeft);

  await page.setViewportSize({ width: SIDEBAR - 1, height: 900 });
  await page.goto("/settings");
  const below = await page.evaluate(() => {
    const rail = document.querySelector('[data-testid="qcms-account-rail"]');
    const main = document.querySelector("main#main-content");
    if (rail === null || main === null) throw new Error("the rail and the column must both exist");
    return {
      railBottom: rail.getBoundingClientRect().bottom,
      mainTop: main.getBoundingClientRect().top,
    };
  });
  expect(below.railBottom, "stacked above the column rather than beside it").toBeLessThanOrEqual(
    below.mainTop,
  );
});

test("1479 holds the same two rows on My account and My access, marking the screen", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.setViewportSize({ width: 1280, height: 900 });

  for (const [path, current] of [
    ["/settings", "My account"],
    ["/me/access", "My access"],
  ] as const) {
    await page.goto(path);
    const rail = page.getByTestId("qcms-account-rail");
    await expect(rail.getByRole("link")).toHaveText(["My account", "My access"]);
    await expect(rail.locator('[aria-current="page"]'), `${path} marks one row`).toHaveText(
      current,
    );
  }

  await railRow(page, "My account").click();
  await expect(page).toHaveURL(/\/settings$/u);
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveText("My account");
});

test("1479 shows every My account section on the page, each under its own heading", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/settings");

  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1 })).toHaveText("My account");
  await expect(main.getByRole("heading", { level: 2 })).toHaveText(
    SETTINGS_SECTIONS.map((section) => t(section.labelKey)),
  );
  await expect(page.getByLabel("Current password")).toBeVisible();

  await page.goto("/settings#two-factor");
  await expect(page.locator("#two-factor")).toBeInViewport();

  await page.goto("/settings?changed=1");
  await expect(
    page.getByText("Your password was changed and other sessions were signed out."),
  ).toBeVisible();
});

test("1479 names My access in a visible heading", async ({ page }) => {
  test.setTimeout(300_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/me/access");

  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
});

test("655 caps My account at 40rem and leaves it against the rail, not centred", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/settings");

  const measured = await page.evaluate(() => {
    const main = document.querySelector("main#main-content");
    const rail = document.querySelector('[data-testid="qcms-account-rail"]');
    if (main === null || rail === null) throw new Error("the column and the rail must exist");
    return {
      cap: Number.parseFloat(getComputedStyle(main).maxWidth),
      width: main.getBoundingClientRect().width,
      left: main.getBoundingClientRect().left,
      railRight: rail.getBoundingClientRect().right,
      viewportWidth: document.documentElement.clientWidth,
    };
  });
  expect(measured.cap, "the POC's own `max-width: 40rem`").toBe(PROSE_CAP);
  expect(measured.width).toBe(PROSE_CAP);
  expect(measured.left, "left-anchored against the rail's track").toBe(measured.railRight);
  expect(measured.left).toBeLessThan((measured.viewportWidth - PROSE_CAP) / 2);
});

test("655 leaves every other screen without the Account rail, on a hard load and on a soft one", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await signInWithTotp(page, EMAIL, totpSecret);
  await page.setViewportSize({ width: 1280, height: 900 });

  await page.goto("/questions");
  await expect(page.getByTestId("qcms-account-rail")).toHaveCount(0);

  // Soft navigation keeps unmatched parallel-slot state, which a goto-only check cannot see.
  for (const [name, path] of [
    ["Questions", "/questions"],
    ["Forms", "/forms"],
    ["Operations", "/operations"],
  ] as const) {
    await page.goto("/settings");
    await expect(page.getByTestId("qcms-account-rail")).toBeVisible();
    await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`, "u"));
    await expect
      .soft(page.getByTestId("qcms-account-rail"), `walking to ${path} leaves the rail behind`)
      .toHaveCount(0);
  }
});
