import type { Page } from "@playwright/test";

import { expect, test } from "./support/gates.js";
import { readFixtures } from "./support/fixtures.js";
import {
  KS,
  advanceToCoverStep,
  answerPosted,
  blurActive,
  checkOption,
  chooseFromSelect,
  chooseRadio,
  chooseSingleChoice,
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

function stepInAddress(page: Page): string | null {
  return address(page).searchParams.get("step");
}

function onFirstStep(page: Page) {
  return expect(page.getByRole("textbox", { name: KS.fullName })).toBeVisible();
}

function onSecondStep(page: Page) {
  return expect(page.getByRole("heading", { name: "Driving history" })).toBeVisible();
}

async function reachSecondStep(page: Page): Promise<void> {
  const { kitchenSinkSlug } = readFixtures();
  await startKitchenSink(page, kitchenSinkSlug);
  await fillText(page, KS.fullName, "Ada Lovelace");
  await enterDate(page, "05171990");
  await continueStep(page);
  await onSecondStep(page);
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
  expect(stepInAddress(page)).toBe("1");
  await chooseRadio(page, "No");

  const back = stepServed(page);
  await page.goBack();
  await back;
  await onFirstStep(page);
  await expect(page.getByRole("textbox", { name: KS.fullName })).toHaveValue("Ada Lovelace");
  expect(address(page).pathname).toBe(session);
  expect(stepInAddress(page)).toBe("0");

  const forward = stepServed(page);
  await page.goForward();
  await forward;
  await onSecondStep(page);
  await expect(page.getByRole("radio", { name: "No" })).toBeChecked();
  expect(stepInAddress(page)).toBe("1");
  expect(documentRequests, "history moves stay inside the hydrated flow").toEqual([]);

  await page.goBack();
  await onFirstStep(page);
  await page.goBack();
  await page.waitForURL((url) => url.pathname === `/f/${kitchenSinkSlug}`);
  await expect(page.getByRole("link", { name: "Continue where you left off" })).toBeVisible();
});

test("a refused browser Forward is undone, and Forward again moves once the step is fixed", async ({
  page,
}) => {
  await reachSecondStep(page);
  await page.goBack();
  await onFirstStep(page);
  await clearText(page, KS.fullName);

  await page.goForward();
  await expect(page.getByRole("alert").filter({ hasText: KS.fullName })).toBeVisible();
  await onFirstStep(page);
  await expect.poll(() => stepInAddress(page)).toBe("0");

  await fillText(page, KS.fullName, "Ada Lovelace");
  const served = stepServed(page);
  await page.goForward();
  await served;
  await onSecondStep(page);
  expect(stepInAddress(page)).toBe("1");
});

test("browser Back after a refused Forward leaves for the entry page in one press", async ({
  page,
}) => {
  const { kitchenSinkSlug } = readFixtures();
  await reachSecondStep(page);
  await page.goBack();
  await onFirstStep(page);
  await clearText(page, KS.fullName);

  await page.goForward();
  await expect(page.getByRole("alert").filter({ hasText: KS.fullName })).toBeVisible();
  await expect.poll(() => stepInAddress(page)).toBe("0");

  await page.goBack();
  await page.waitForURL((url) => url.pathname === `/f/${kitchenSinkSlug}`);
});

test("browser Forward commits an edit still in focus before the Continue gate", async ({
  page,
}) => {
  await reachSecondStep(page);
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
  await expect.poll(() => stepInAddress(page)).toBe("0");
});

test("a browser Back refused by an owed save is undone, and Back again moves once it saves", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 503, url: /\/answers$/ });
  await reachSecondStep(page);
  await chooseRadio(page, "No");
  await checkOption(page, "Breakdown");

  let failing = true;
  await page.route("**/answers", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as { questionId?: string };
    if (failing && body.questionId === "q_extra_detail") {
      await route.fulfill({ status: 503, body: "" });
      return;
    }
    await route.continue();
  });
  const detail = page.getByRole("textbox", { name: KS.extraDetail });
  await detail.fill("Kerbed a wheel");
  await blurActive(page);
  await expect(page.getByTestId("flow-failure")).toBeVisible();

  const refused = page.waitForResponse(
    (r) => r.url().includes("/answers") && r.request().method() === "POST" && r.status() === 503,
  );
  await page.goBack();
  await refused;
  await expect.poll(() => stepInAddress(page)).toBe("1");
  await onSecondStep(page);
  await expect(detail).toHaveValue("Kerbed a wheel");

  failing = false;
  const served = stepServed(page);
  await page.goBack();
  await served;
  await onFirstStep(page);
  expect(stepInAddress(page)).toBe("0");
});

test("browser Forward on the last view never submits", async ({ page }) => {
  const { kitchenSinkSlug } = readFixtures();
  await advanceToCoverStep(page, kitchenSinkSlug);
  await chooseSingleChoice(page, "Standard");
  await chooseFromSelect(page, "q_body_type", "Wagon");
  await expect(page.getByTestId("primary-action")).toHaveText("Submit");
  expect(stepInAddress(page)).toBe("2");

  const sent: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (url.includes("/submit") || url.includes("/step")) sent.push(url);
  });

  // An entry past the last view, as a branch that shortened the form leaves behind.
  await page.evaluate(() => {
    const state = window.history.state as Record<string, unknown>;
    const position = typeof state["qcmsEntry"] === "number" ? state["qcmsEntry"] : 0;
    const url = new URL(window.location.href);
    url.searchParams.set("step", "3");
    window.history.pushState({ ...state, qcmsStep: 3, qcmsEntry: position + 1 }, "", url);
  });
  await page.goBack();
  await expect.poll(() => stepInAddress(page)).toBe("2");

  await page.goForward();
  await expect.poll(() => stepInAddress(page)).toBe("2");
  await expect(page.getByRole("heading", { name: "Your cover" })).toBeVisible();
  await expect(page.getByTestId("primary-action")).toHaveText("Submit");
  expect(sent, "Forward neither submits nor re-reads the view").toEqual([]);
});

test("a reload of a history entry serves that entry's step", async ({ page }) => {
  await reachSecondStep(page);
  await page.goBack();
  await onFirstStep(page);
  await page.reload();
  await onFirstStep(page);
  await expect(page.getByRole("textbox", { name: KS.fullName })).toHaveValue("Ada Lovelace");
});

test("an address naming a view the API refuses is corrected to the view served", async ({
  page,
}) => {
  await reachSecondStep(page);
  const session = address(page).pathname;
  await page.goBack();
  await onFirstStep(page);
  await clearText(page, KS.fullName);

  await page.goto(`${session}?step=1`);
  await onFirstStep(page);
  await expect.poll(() => stepInAddress(page)).toBe("0");
});
