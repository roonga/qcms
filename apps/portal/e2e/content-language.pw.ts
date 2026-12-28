import { openAppearance } from "./support/appearance.js";
import { readFixtures } from "./support/fixtures.js";
import { ACCIDENT_LABEL, startAnonymousFlow } from "./support/flow.js";
import { expect, test } from "./support/gates.js";
import { starveScripts } from "./support/script-starve.js";

/* The chrome speaks the catalog's language and the form's own text is marked with the
   form's, so a screen reader switches voice at the boundary (WCAG 3.1.2). */

test("the form's own text carries the form's language, scripted and without scripting", async ({
  page,
}) => {
  const { slug } = readFixtures();
  await startAnonymousFlow(page, slug);

  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByTestId("form-name")).toHaveAttribute("lang", "en");
  await expect(page.getByTestId("form-name")).toHaveAttribute("dir", "ltr");
  const question = page.locator("[lang='en'][dir='ltr']").filter({ hasText: ACCIDENT_LABEL });
  await expect(question.first()).toBeVisible();

  const starvation = await starveScripts(page);
  await page.reload();
  expect(starvation.starvedCount(), "the server render must be the one measured").toBeGreaterThan(
    0,
  );
  await expect(
    page.locator("[lang='en'][dir='ltr']").filter({ hasText: ACCIDENT_LABEL }).first(),
  ).toBeVisible();
  starvation.restore();
});

test("the font menu names its groups and the system entry from the catalog", async ({ page }) => {
  const { slug } = readFixtures();
  await startAnonymousFlow(page, slug);
  await openAppearance(page);
  const select = page.getByTestId("appearance-font");
  await expect(select.locator("optgroup").first()).toHaveAttribute("label", "System");
  await expect(select.locator("option[value='system']")).toHaveText("System default");
});
