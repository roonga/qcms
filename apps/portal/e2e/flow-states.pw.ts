import { test, expect } from "./support/gates.js";

import { openDb } from "./support/db.js";
import { readFixtures } from "./support/fixtures.js";
import {
  KS,
  answerPosted,
  blurActive,
  checkOption,
  chooseRadio,
  continueStep,
  dateParts,
  dateSegmentOrder,
  enterDate,
  fillText,
  startKitchenSink,
  stepServed,
} from "./support/kitchen-sink.js";

import type { Page } from "@playwright/test";
import { progressIndicator } from "./support/flow.js";

function sessionIdOf(url: string): string {
  return new URL(url).pathname.split("/")[2] ?? "";
}

/** The save the outage took, which the spec waits for before pressing anything. */
function answerRefused(page: Page): Promise<unknown> {
  return page.waitForResponse(
    (r) => r.url().includes("/answers") && r.request().method() === "POST" && r.status() === 503,
  );
}

async function settleFrames(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
}

function countStepReads(page: Page): { readonly count: () => number } {
  let reads = 0;
  page.on("request", (request) => {
    if (request.method() === "GET" && new URL(request.url()).pathname.endsWith("/step")) {
      reads += 1;
    }
  });
  return { count: () => reads };
}

const LOST = "We could not connect. Please try again.";

test("the first Continue after typing is not lost while the blur's save is in flight (P4)", async ({
  page,
}) => {
  const { kitchenSinkSlug } = readFixtures();
  await startKitchenSink(page, kitchenSinkSlug);
  await enterDate(page, "05171990");

  let release = (): void => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let arrived = (): void => {};
  const postIssued = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  await page.route("**/answers", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as { questionId?: string };
    if (body.questionId === "q_full_name") {
      arrived();
      await held;
    }
    await route.continue();
  });

  await page.getByRole("textbox", { name: KS.fullName }).fill("Ada Lovelace");
  const primary = page.getByTestId("primary-action");
  await primary.scrollIntoViewIfNeeded();
  const box = await primary.boundingBox();
  if (box === null) throw new Error("the primary action has no box");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);

  await page.mouse.down();
  await postIssued;
  await settleFrames(page);
  await page.mouse.up();

  const served = stepServed(page);
  release();
  await served;
  await expect(page.getByRole("heading", { name: "Driving history" })).toBeVisible();
});

test("a double press of Continue advances one step (P4)", async ({ page }) => {
  const { kitchenSinkSlug } = readFixtures();
  await startKitchenSink(page, kitchenSinkSlug);
  await fillText(page, KS.fullName, "Ada Lovelace");
  await enterDate(page, "05171990");

  let release = (): void => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/step\?step=\d+$/, async (route) => {
    await held;
    await route.continue();
  });
  const reads = countStepReads(page);

  const primary = page.getByTestId("primary-action");
  await primary.scrollIntoViewIfNeeded();
  const box = await primary.boundingBox();
  if (box === null) throw new Error("the primary action has no box");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.click(x, y);
  await expect(primary).toHaveAttribute("aria-disabled", "true");
  await page.mouse.click(x, y);

  const served = stepServed(page);
  release();
  await served;
  await expect(page.getByRole("heading", { name: "Driving history" })).toBeVisible();
  await expect(primary).not.toHaveAttribute("aria-disabled", "true");
  await expect(progressIndicator(page)).toHaveText("Step 2 of 3");
  expect(reads.count()).toBe(1);
});

test("an expired session lands on the expired screen, not a network failure (P2)", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 409, url: /\/answers$/ });
  const { kitchenSinkSlug, databaseUrl } = readFixtures();
  await startKitchenSink(page, kitchenSinkSlug);
  const sessionId = sessionIdOf(page.url());
  expect(sessionId).toMatch(/^ses_/);

  const db = await openDb(databaseUrl);
  try {
    await db.expireSession(sessionId);
  } finally {
    await db.close();
  }

  await page.getByRole("textbox", { name: KS.fullName }).fill("Ada Lovelace");
  await blurActive(page);

  await expect(page.getByRole("heading", { name: "This form has timed out" })).toBeVisible();
  await expect(page.getByText(LOST)).toHaveCount(0);
});

test("a session submitted elsewhere lands on the completion screen on Continue (P2)", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 409, url: /\/step\?step=\d+$/ });
  const { kitchenSinkSlug, databaseUrl } = readFixtures();
  await startKitchenSink(page, kitchenSinkSlug);
  const sessionId = sessionIdOf(page.url());
  await fillText(page, KS.fullName, "Ada Lovelace");
  await enterDate(page, "05171990");

  const db = await openDb(databaseUrl);
  try {
    await db.markSessionSubmitted(sessionId);
  } finally {
    await db.close();
  }

  await page.getByTestId("primary-action").click();

  await expect(
    page.getByRole("heading", { name: "Thank you, your responses were received" }),
  ).toBeVisible();
  await expect(page.getByText(LOST)).toHaveCount(0);
});

test("a failed Continue is reported beside the actions and its retry clears it (P9)", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 503, url: /\/step\?step=\d+$/ });
  const { kitchenSinkSlug } = readFixtures();
  await startKitchenSink(page, kitchenSinkSlug);
  await fillText(page, KS.fullName, "Ada Lovelace");
  await enterDate(page, "05171990");

  let failOnce = true;
  await page.route(/\/step\?step=\d+$/, async (route) => {
    if (failOnce) {
      failOnce = false;
      await route.fulfill({ status: 503, body: "" });
      return;
    }
    await route.continue();
  });

  const primary = page.getByTestId("primary-action");
  await primary.click();
  const notice = page.getByTestId("flow-failure");
  await expect(notice).toBeVisible();
  await expect(notice.getByRole("alert")).toHaveText(LOST);
  await expect(notice).toBeInViewport();
  await expect(primary).toBeInViewport();
  await expect(page.getByRole("heading", { name: "About you" })).toBeVisible();

  const served = stepServed(page);
  await notice.getByRole("button", { name: "Try again" }).click();
  await served;
  await expect(page.getByRole("heading", { name: "Driving history" })).toBeVisible();
  await expect(notice).toHaveCount(0);
});

/**
 * A navigation's own success retires the answer notice, so the press has to settle the
 * save first: nothing else stops an optional answer from being advanced over.
 */
test("a Continue after a failed optional save re-posts it before moving (#1079)", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 503, url: /\/answers$/ });
  const { kitchenSinkSlug, databaseUrl } = readFixtures();
  await startKitchenSink(page, kitchenSinkSlug);
  const sessionId = sessionIdOf(page.url());
  await fillText(page, KS.fullName, "Ada Lovelace");
  await enterDate(page, "05171990");
  await continueStep(page);
  await chooseRadio(page, "No");
  await checkOption(page, "Breakdown");

  let failOnce = true;
  await page.route("**/answers", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as { questionId?: string };
    if (failOnce && body.questionId === "q_extra_detail") {
      failOnce = false;
      await route.fulfill({ status: 503, body: "" });
      return;
    }
    await route.continue();
  });

  const detail = page.getByRole("textbox", { name: KS.extraDetail });
  await detail.fill("Kerbed a wheel");
  await blurActive(page);
  await expect(page.getByTestId("flow-failure")).toBeVisible();

  const resent = page.waitForResponse(
    (r) => r.url().includes("/answers") && r.request().method() === "POST" && r.status() === 200,
  );
  const served = stepServed(page);
  await page.getByTestId("primary-action").click();
  await resent;
  await served;

  await expect(page.getByRole("heading", { name: "Your cover" })).toBeVisible();
  await expect(page.getByTestId("flow-failure")).toHaveCount(0);

  const db = await openDb(databaseUrl);
  try {
    expect((await db.latestAnswers(sessionId)).get("q_extra_detail")).toBe("Kerbed a wheel");
  } finally {
    await db.close();
  }
});

test("a Continue whose re-post fails again keeps the step and the notice (#1079)", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 503, url: /\/answers$/ });
  const { kitchenSinkSlug } = readFixtures();
  await startKitchenSink(page, kitchenSinkSlug);
  await fillText(page, KS.fullName, "Ada Lovelace");
  await enterDate(page, "05171990");
  await continueStep(page);
  await chooseRadio(page, "No");
  await checkOption(page, "Breakdown");

  const reads = countStepReads(page);
  await page.route("**/answers", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as { questionId?: string };
    if (body.questionId === "q_extra_detail") {
      await route.fulfill({ status: 503, body: "" });
      return;
    }
    await route.continue();
  });

  await page.getByRole("textbox", { name: KS.extraDetail }).fill("Kerbed a wheel");
  await blurActive(page);
  const notice = page.getByTestId("flow-failure");
  await expect(notice).toBeVisible();

  const refused = page.waitForResponse(
    (r) => r.url().includes("/answers") && r.request().method() === "POST" && r.status() === 503,
  );
  await page.getByTestId("primary-action").click();
  await refused;

  // The press is spent on the save, not on the move: the answer is still on the page with
  // its notice, and no step was read.
  await expect(page.getByRole("heading", { name: "Driving history" })).toBeVisible();
  await expect(notice).toBeVisible();
  await expect(notice).toBeInViewport();
  await expect(page.getByRole("textbox", { name: KS.extraDetail })).toHaveValue("Kerbed a wheel");
  expect(reads.count()).toBe(0);
});

/** One outage, two answers: the notice stands for both, so the press owes both. */
test("a Continue re-posts every save the outage took, in order (#1079)", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 503, url: /\/answers$/ });
  const { kitchenSinkSlug, databaseUrl } = readFixtures();
  await startKitchenSink(page, kitchenSinkSlug);
  const sessionId = sessionIdOf(page.url());

  let outage = true;
  const owed = ["q_full_name", "q_dob"];
  const posted: string[] = [];
  await page.route("**/answers", async (route) => {
    const questionId =
      (JSON.parse(route.request().postData() ?? "{}") as { questionId?: string }).questionId ?? "";
    if (outage) {
      await route.fulfill({ status: 503, body: "" });
      return;
    }
    posted.push(questionId);
    await route.continue();
  });

  const nameRefused = answerRefused(page);
  await page.getByRole("textbox", { name: KS.fullName }).fill("Ada Lovelace");
  await blurActive(page);
  await nameRefused;

  const dobRefused = answerRefused(page);
  const group = page.getByRole("group", { name: KS.dob });
  const order = await dateSegmentOrder(group);
  const parts = dateParts("05171990");
  await group.getByRole("spinbutton", { name: new RegExp(order[0] ?? "month", "i") }).click();
  await page.keyboard.type(order.map((part) => parts[part]).join(""));
  await blurActive(page);
  await dobRefused;
  await expect(page.getByTestId("flow-failure")).toBeVisible();

  outage = false;
  const served = stepServed(page);
  await page.getByTestId("primary-action").click();
  await served;

  await expect(page.getByRole("heading", { name: "Driving history" })).toBeVisible();
  await expect(page.getByTestId("flow-failure")).toHaveCount(0);
  expect(posted).toEqual(owed);

  const db = await openDb(databaseUrl);
  try {
    const answers = await db.latestAnswers(sessionId);
    expect(answers.get("q_full_name")).toBe("Ada Lovelace");
    expect(answers.get("q_dob")).toBe("1990-05-17");
  } finally {
    await db.close();
  }
});

/** Back owes the same save Continue does, and the rail jump below it too. */
test("a Back after a failed save re-posts it before moving (#1079)", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 503, url: /\/answers$/ });
  const { kitchenSinkSlug, databaseUrl } = readFixtures();
  await startKitchenSink(page, kitchenSinkSlug);
  const sessionId = sessionIdOf(page.url());
  await fillText(page, KS.fullName, "Ada Lovelace");
  await enterDate(page, "05171990");
  await continueStep(page);
  await chooseRadio(page, "No");
  await checkOption(page, "Breakdown");

  let outage = true;
  await page.route("**/answers", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as { questionId?: string };
    if (outage && body.questionId === "q_extra_detail") {
      await route.fulfill({ status: 503, body: "" });
      return;
    }
    await route.continue();
  });

  const refused = answerRefused(page);
  await page.getByRole("textbox", { name: KS.extraDetail }).fill("Kerbed a wheel");
  await blurActive(page);
  await refused;
  await expect(page.getByTestId("flow-failure")).toBeVisible();

  outage = false;
  const resent = answerPosted(page);
  const served = stepServed(page);
  await page.getByTestId("back-action").click();
  await resent;
  await served;

  await expect(page.getByRole("heading", { name: "About you" })).toBeVisible();
  await expect(page.getByTestId("flow-failure")).toHaveCount(0);

  const db = await openDb(databaseUrl);
  try {
    expect((await db.latestAnswers(sessionId)).get("q_extra_detail")).toBe("Kerbed a wheel");
  } finally {
    await db.close();
  }
});

test("a not-visible refusal re-reads the current step and moves nothing (#1041)", async ({
  page,
  browserGuard,
}) => {
  browserGuard.expectRequestFailure({ status: 409, url: /\/answers$/ });
  const { kitchenSinkSlug } = readFixtures();
  await startKitchenSink(page, kitchenSinkSlug);
  await fillText(page, KS.fullName, "Ada Lovelace");
  await enterDate(page, "05171990");
  await continueStep(page);
  const heading = page.getByRole("heading", { name: "Driving history" });
  await expect(heading).toBeVisible();
  await expect(progressIndicator(page)).toHaveText("Step 2 of 3");

  await page.route("**/answers", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as { questionId?: string };
    if (body.questionId === "q_at_fault_accident") {
      await route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "QUESTION_NOT_VISIBLE" } }),
      });
      return;
    }
    await route.continue();
  });
  const reread = page.waitForRequest(
    (request) => request.method() === "GET" && new URL(request.url()).pathname.endsWith("/step"),
  );
  const served = stepServed(page);

  await page.getByText("No", { exact: true }).click();

  const request = await reread;
  expect(new URL(request.url()).search).toBe("?step=1");
  await served;

  await expect(heading).toBeVisible();
  await expect(progressIndicator(page)).toHaveText("Step 2 of 3");
  await expect(page.getByTestId("flow-failure")).toHaveCount(0);
  await expect(page.getByText(LOST)).toHaveCount(0);
});
