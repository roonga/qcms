import type { Page } from "@playwright/test";

import { expect, test } from "./support/gates.js";
import { readFixtures } from "./support/fixtures.js";
import {
  KS,
  answerPosted,
  chooseRadio,
  clearText,
  continueStep,
  enterDate,
  fillText,
  startKitchenSink,
  stepServed,
} from "./support/kitchen-sink.js";

function address(page: Page): URL {
  return new URL(page.url());
}

function onFirstStep(page: Page) {
  return expect(page.getByRole("textbox", { name: KS.fullName })).toBeVisible();
}

function onSecondStep(page: Page) {
  return expect(page.getByRole("heading", { name: "Driving history" })).toBeVisible();
}

test("browser Back and Forward walk the form's own steps, in the same session", async ({
  page,
}) => {
  const { kitchenSinkSlug } = readFixtures();
  await startKitchenSink(page, kitchenSinkSlug);
  const session = address(page).pathname;
  const documentRequests: string[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "document" || request.url().includes("_rsc")) {
      documentRequests.push(request.url());
    }
  });

  await fillText(page, KS.fullName, "Ada Lovelace");
  await enterDate(page, "05171990");
  await continueStep(page);
  await onSecondStep(page);
  expect(address(page).pathname).toBe(session);
  expect(address(page).searchParams.get("step")).toBe("1");
  await chooseRadio(page, "No");

  const back = stepServed(page);
  await page.goBack();
  await back;
  await onFirstStep(page);
  await expect(page.getByRole("textbox", { name: KS.fullName })).toHaveValue("Ada Lovelace");
  expect(address(page).pathname).toBe(session);
  expect(address(page).searchParams.get("step")).toBe("0");

  const forward = stepServed(page);
  await page.goForward();
  await forward;
  await onSecondStep(page);
  await expect(page.getByRole("radio", { name: "No" })).toBeChecked();
  expect(address(page).searchParams.get("step")).toBe("1");
  expect(documentRequests, "history moves stay inside the hydrated flow").toEqual([]);

  await page.goBack();
  await onFirstStep(page);
  await page.goBack();
  await page.waitForURL((url) => url.pathname === `/f/${kitchenSinkSlug}`);
  await expect(page.getByRole("link", { name: "Continue where you left off" })).toBeVisible();
});

test("browser Forward takes the Continue gate and stays put when it refuses", async ({ page }) => {
  const { kitchenSinkSlug } = readFixtures();
  await startKitchenSink(page, kitchenSinkSlug);
  await fillText(page, KS.fullName, "Ada Lovelace");
  await enterDate(page, "05171990");
  await continueStep(page);
  await onSecondStep(page);

  await page.goBack();
  await onFirstStep(page);
  await clearText(page, KS.fullName);

  await page.goForward();
  await expect(page.getByRole("alert").filter({ hasText: KS.fullName })).toBeVisible();
  await onFirstStep(page);
  await expect.poll(() => address(page).searchParams.get("step")).toBe("0");

  await fillText(page, KS.fullName, "Ada Lovelace");
  await continueStep(page);
  await onSecondStep(page);
  expect(address(page).searchParams.get("step")).toBe("1");
});

test("browser Forward commits an edit still in focus before the Continue gate", async ({
  page,
}) => {
  const { kitchenSinkSlug } = readFixtures();
  await startKitchenSink(page, kitchenSinkSlug);
  await fillText(page, KS.fullName, "Ada Lovelace");
  await enterDate(page, "05171990");
  await continueStep(page);
  await onSecondStep(page);

  await page.goBack();
  await onFirstStep(page);
  const name = page.getByRole("textbox", { name: KS.fullName });
  await name.click();
  await name.press("ControlOrMeta+a");
  await name.press("Backspace");
  await expect(name).toBeFocused();

  const retracted = answerPosted(page);
  await page.goForward();
  await retracted;
  await expect(page.getByRole("alert").filter({ hasText: KS.fullName })).toBeVisible();
  await onFirstStep(page);
  await expect(name).toHaveValue("");
  await expect.poll(() => address(page).searchParams.get("step")).toBe("0");
});

test("a reload of a history entry serves that entry's step", async ({ page }) => {
  const { kitchenSinkSlug } = readFixtures();
  await startKitchenSink(page, kitchenSinkSlug);
  await fillText(page, KS.fullName, "Ada Lovelace");
  await enterDate(page, "05171990");
  await continueStep(page);
  await onSecondStep(page);

  await page.goBack();
  await onFirstStep(page);
  await page.reload();
  await onFirstStep(page);
  await expect(page.getByRole("textbox", { name: KS.fullName })).toHaveValue("Ada Lovelace");
});
