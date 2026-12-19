import { readFixtures } from "./support/fixtures.js";
import { ACCIDENT_LABEL, startAnonymousFlow } from "./support/flow.js";
import { expect, test } from "./support/gates.js";
import { waitForHydration } from "./support/hydration.js";
import { holdScripts } from "./support/script-starve.js";
import { FONT_COOKIE, MODE_COOKIE } from "../lib/appearance.js";
import { HYDRATED_ATTRIBUTE } from "../lib/hydration.js";

const CPU_THROTTLE_RATE = 6;

test("an Appearance choice made before hydration survives the swap to the scripted step", async ({
  page,
}) => {
  const { slug } = readFixtures();
  await startAnonymousFlow(page, slug);
  const stepUrl = page.url();
  const font = page.getByTestId("appearance-font");
  const otherFont = await font.evaluate(
    (select) =>
      [...(select as HTMLSelectElement).options].find((option) => !option.selected)?.value ?? "",
  );
  expect(otherFont, "the harness must offer a second font").not.toBe("");

  const scripts = await holdScripts(page);
  const client = await page.context().newCDPSession(page);
  await client.send("Emulation.setCPUThrottlingRate", { rate: CPU_THROTTLE_RATE });
  try {
    await page.goto(stepUrl, { waitUntil: "commit" });
    await expect(page.getByText(ACCIDENT_LABEL)).toBeVisible();

    await page.locator('[data-testid="appearance"] > summary').click();
    await page.locator('[data-testid="appearance-mode"] label[data-value="hc"]').click();
    await page.getByTestId("appearance-font").selectOption(otherFont);
    expect(
      await page.evaluate(
        (attribute) => document.documentElement.hasAttribute(attribute),
        HYDRATED_ATTRIBUTE,
      ),
      "the gesture must land before hydration",
    ).toBe(false);
    expect(scripts.heldCount(), "the bundle must have been requested and held").toBeGreaterThan(0);

    scripts.release();
    await waitForHydration(page);
  } finally {
    scripts.release();
    await client.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  }

  await expect(page.getByTestId("primary-action")).toBeVisible();
  await expect(page.getByTestId("appearance")).toHaveJSProperty("open", true);
  await expect(page.locator('[data-testid="appearance-mode"] input[value="hc"]')).toBeChecked();
  await expect(page.locator("html")).toHaveClass(/\bhc\b/u);
  const cookies = await page.context().cookies();
  expect(cookies.find((cookie) => cookie.name === MODE_COOKIE)?.value).toBe("hc");
  await expect(page.getByTestId("appearance-font")).toHaveValue(otherFont);
  await expect(page.locator("html")).toHaveClass(new RegExp(`\\bfont-${otherFont}\\b`, "u"));
  expect(cookies.find((cookie) => cookie.name === FONT_COOKIE)?.value).toBe(otherFont);
});
