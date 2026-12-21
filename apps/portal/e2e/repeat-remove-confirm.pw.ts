import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { expect, test } from "./support/gates.js";
import { readFixtures } from "./support/fixtures.js";
import { waitForHydration } from "./support/hydration.js";
import { starveScripts } from "./support/script-starve.js";

const { repeatFleetSlug, repeatTableSlug } = readFixtures();

const ADD = "Add Vehicle";
const PROMPT = (ordinal: number): string => `Remove Vehicle ${String(ordinal)} and its answers?`;
const removeName = (ordinal: number): string => `Remove Vehicle ${String(ordinal)}`;
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

function card(page: Page, ordinal: number) {
  return page.locator("fieldset[data-qcms-instance]").nth(ordinal - 1);
}

function rosterPosts(page: Page): () => number {
  let count = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && /\/roster$/.test(new URL(request.url()).pathname)) {
      count += 1;
    }
  });
  return () => count;
}

async function rosterWritten(page: Page, press: () => Promise<void>): Promise<void> {
  const written = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" && /\/roster$/.test(new URL(response.url()).pathname),
  );
  await press();
  expect((await written).status()).toBe(200);
}

async function expectAxeClean(page: Page, label: string): Promise<void> {
  const results = await new AxeBuilder({ page })
    .exclude("nextjs-portal")
    .options({ runOnly: { type: "tag", values: AXE_TAGS } })
    .analyze();
  expect(results.violations, `axe violations at "${label}"`).toEqual([]);
}

async function fillPlate(page: Page, ordinal: number, value: string): Promise<void> {
  const field = card(page, ordinal).getByLabel("Registration plate");
  const posted = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" && /\/answers$/.test(new URL(response.url()).pathname),
  );
  await field.fill(value);
  await field.blur();
  await posted;
}

test.describe("with scripting", () => {
  test("an empty instance is removed at once, a filled one asks first", async ({ page }) => {
    await page.goto(`/f/${repeatFleetSlug}`);
    await page.getByRole("button", { name: "Start" }).click();
    await page.waitForURL(/\/s\/ses_/);
    await waitForHydration(page);
    await fillPlate(page, 1, "AAA111");

    await rosterWritten(page, () => page.getByRole("button", { name: ADD }).click());
    await rosterWritten(page, () => page.getByRole("button", { name: removeName(2) }).click());
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(page.locator("fieldset[data-qcms-instance]")).toHaveCount(1);

    await rosterWritten(page, () => page.getByRole("button", { name: ADD }).click());
    const posts = rosterPosts(page);
    const remove = page.getByRole("button", { name: removeName(1) });
    await remove.click();
    const dialog = page.getByRole("alertdialog", { name: PROMPT(1) });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    await expectAxeClean(page, "remove confirmation open");

    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(remove).toBeFocused();
    await expect(card(page, 1).getByLabel("Registration plate")).toHaveValue("AAA111");
    expect(posts(), "Cancel writes nothing").toBe(0);

    await remove.press("Enter");
    // Escape is only heard once the dialog holds focus.
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(remove).toBeFocused();
    expect(posts(), "Escape writes nothing").toBe(0);

    const survivor = await card(page, 2).getAttribute("data-qcms-instance");
    await remove.click();
    await rosterWritten(page, () =>
      dialog.getByRole("button", { name: "Remove", exact: true }).click(),
    );
    await expect(page.locator("fieldset[data-qcms-instance]")).toHaveCount(1);
    await expect(page.locator(":focus")).toHaveAttribute("id", survivor!);
  });

  test("a table marks its required columns and asks before removing a filled row", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/f/${repeatTableSlug}`);
    await page.getByRole("button", { name: "Start" }).click();
    await page.waitForURL(/\/s\/ses_/);
    await waitForHydration(page);

    const mark = page.locator('th[data-qcms-column="q_rt_plate"] .qcms-repeat-table__required');
    await expect(mark).toBeVisible();
    await expect(mark).toHaveAttribute("aria-hidden", "true");
    await expect(
      page.locator('th[data-qcms-column="q_rt_service_date"] .qcms-repeat-table__required'),
    ).toHaveCount(0);

    const plate = page
      .locator("tbody tr[data-qcms-instance]")
      .first()
      .getByRole("textbox", { name: "Vehicle 1, Registration plate" });
    const posted = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        /\/answers$/.test(new URL(response.url()).pathname),
    );
    await plate.fill("AAA111");
    await plate.blur();
    await posted;
    await rosterWritten(page, () => page.getByRole("button", { name: ADD }).click());

    await page.getByRole("button", { name: removeName(1) }).click();
    const dialog = page.getByRole("alertdialog", { name: PROMPT(1) });
    await expect(dialog).toBeVisible();
    await rosterWritten(page, () =>
      dialog.getByRole("button", { name: "Remove", exact: true }).click(),
    );
    await expect(page.locator("tbody tr[data-qcms-instance]")).toHaveCount(1);
  });
});

test.describe("without scripting", () => {
  test.use({ javaScriptEnabled: false });

  async function press(page: Page, button: import("@playwright/test").Locator): Promise<void> {
    const served = page.waitForResponse((response) => response.request().isNavigationRequest(), {
      timeout: 120_000,
    });
    await button.click();
    expect((await served).status()).toBe(200);
  }

  test("a filled instance asks through the server, Cancel keeps it, Remove removes it", async ({
    page,
  }) => {
    test.slow();
    await page.goto(`/f/${repeatFleetSlug}`);
    await page.getByRole("button", { name: "Start" }).click();
    await page.waitForURL(/\/s\/ses_/);
    await card(page, 1).getByLabel("Registration plate").fill("AAA111");
    await press(page, page.getByRole("button", { name: ADD }));

    // Typed into the instance this press added, so the answers exist only in the post.
    await card(page, 2).getByLabel("Registration plate").fill("BBB222");
    await press(page, page.getByRole("button", { name: removeName(2) }));

    const pair = page.getByRole("group", { name: PROMPT(2) });
    await expect(pair).toBeVisible();
    const cancel = pair.getByRole("button", { name: "Cancel" });
    await expect(cancel).toHaveAttribute("autofocus", "");
    await expect(cancel).toHaveAttribute("formnovalidate", "");
    await expect(page.getByRole("button", { name: removeName(2) })).toHaveCount(0);
    await expect(card(page, 2).getByLabel("Registration plate")).toHaveValue("BBB222");

    await press(page, cancel);
    await expect(pair).toHaveCount(0);
    await expect(page.locator("fieldset[data-qcms-instance]")).toHaveCount(2);
    await expect(page.getByRole("button", { name: removeName(2) })).toHaveAttribute(
      "autofocus",
      "",
    );
    await expect(card(page, 2).getByLabel("Registration plate")).toHaveValue("BBB222");

    await press(page, page.getByRole("button", { name: removeName(2) }));
    await press(page, pair.getByRole("button", { name: "Remove", exact: true }));
    await expect(page.locator("fieldset[data-qcms-instance]")).toHaveCount(1);
    await expect(card(page, 1).getByLabel("Registration plate")).toHaveValue("AAA111");

    await press(page, page.getByRole("button", { name: ADD }));
    await press(page, page.getByRole("button", { name: removeName(2) }));
    await expect(page.getByRole("group", { name: PROMPT(2) })).toHaveCount(0);
    await expect(page.locator("fieldset[data-qcms-instance]")).toHaveCount(1);
  });

  test("a forged confirm for an instance the session does not hold is refused like a remove", async ({
    page,
  }) => {
    await page.goto(`/f/${repeatFleetSlug}`);
    await page.getByRole("button", { name: "Start" }).click();
    await page.waitForURL(/\/s\/ses_/);
    await press(page, page.getByRole("button", { name: ADD }));

    const refusals: string[] = [];
    for (const word of ["confirmRemove", "remove"]) {
      const remove = page.getByRole("button", { name: removeName(2) });
      await remove.evaluate((node, op) => {
        const button = node as HTMLButtonElement;
        const [, group, , token] = button.value.split(":");
        button.value = `${op}:${group ?? ""}:ins_01FORGED00000000000000000:${token ?? ""}`;
      }, word);
      await press(page, remove);
      const alert = page.getByRole("alert");
      await expect(alert).toBeVisible();
      refusals.push((await alert.textContent()) ?? "");
      await expect(page.locator("fieldset[data-qcms-instance]")).toHaveCount(2);
    }
    expect(refusals[0]).toBe(refusals[1]);
  });
});

// Axe evaluates in the page, so the no-JS render is scanned with the bundle starved rather
// than with scripting disabled.
test("the no-JS remove confirmation has zero axe violations", async ({ page }) => {
  const starvation = await starveScripts(page);
  const served = (): Promise<unknown> =>
    page.waitForResponse((response) => response.request().isNavigationRequest());
  await page.goto(`/f/${repeatFleetSlug}`);
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForURL(/\/s\/ses_/);
  let navigated = served();
  await page.getByRole("button", { name: ADD }).click();
  await navigated;
  await card(page, 2).getByLabel("Registration plate").fill("BBB222");
  navigated = served();
  await page.getByRole("button", { name: removeName(2) }).click();
  await navigated;
  await expect(page.getByRole("group", { name: PROMPT(2) })).toBeVisible();
  expect(
    starvation.starvedCount(),
    "the bundle must have been requested and starved, or this scans the hydrated render",
  ).toBeGreaterThan(0);
  await expectAxeClean(page, "no-JS remove confirmation");
  navigated = served();
  await page.getByRole("button", { name: "Cancel" }).click();
  await navigated;
  await expect(page.getByRole("group", { name: PROMPT(2) })).toHaveCount(0);
});
