import type { Page } from "@playwright/test";

import { settleTransitions } from "@roonga/qcms-e2e-support/animations";

import { DENSITY_LEVELS, densityClass } from "../lib/appearance.js";
import { readFixtures } from "./support/fixtures.js";
import { expect, test } from "./support/gates.js";
import {
  KS,
  answerNumber,
  checkOption,
  chooseFromSelect,
  chooseRadio,
  continueStep,
  enterDate,
  fillText,
  startKitchenSink,
} from "./support/kitchen-sink.js";

interface Measured {
  readonly token: number;
  readonly boxes: readonly { readonly kind: string; readonly height: number }[];
}

/** The one-line controls of the step on screen, at one density. A long-answer box is taller by design. */
async function measure(page: Page, density: string): Promise<Measured> {
  await page.evaluate(
    ({ next, all }) => {
      document.documentElement.classList.remove(...all);
      if (next !== "") document.documentElement.classList.add(next);
    },
    { next: density, all: DENSITY_LEVELS.map(densityClass).filter((name) => name !== "") },
  );
  await settleTransitions(page);
  return page.evaluate(() => {
    const GROUP = '[role="group"][data-rac]';
    const kindOf = (node: Element): string => {
      if (node.matches(".qcms-chrome-button")) return "step button";
      if (node.matches("button")) return "dropdown";
      if (node.matches("input, select")) return "text";
      return node.querySelector('[role="spinbutton"]') === null ? "number" : "date";
    };
    const found = document.querySelectorAll(
      `#portal-main .qcms-chrome-button, [data-qcms-field] :is(input, select, button[aria-haspopup="listbox"], ${GROUP})`,
    );
    return {
      token: Number.parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue("--space-control-h"),
      ),
      boxes: [...found]
        .filter((node) => {
          const box = node.getBoundingClientRect();
          if (box.width < 2 || box.height < 2) return false;
          if (node.closest('[aria-hidden="true"]') !== null) return false;
          if (node instanceof HTMLInputElement && ["checkbox", "radio"].includes(node.type))
            return false;
          if (node.matches(GROUP))
            return node.querySelector(':scope > input, [role="spinbutton"]') !== null;
          return node.closest(GROUP)?.querySelector(":scope > input") == null;
        })
        .map((node) => ({ kind: kindOf(node), height: node.getBoundingClientRect().height })),
    };
  });
}

test("every field and step button is as tall as the density's control height", async ({ page }) => {
  await startKitchenSink(page, readFixtures().kitchenSinkSlug);
  const seen = new Set<string>();

  const check = async (step: string): Promise<void> => {
    for (const level of DENSITY_LEVELS) {
      const { token, boxes } = await measure(page, densityClass(level));
      for (const { kind, height } of boxes) {
        seen.add(kind);
        expect.soft(height, `${step}, ${level}: the ${kind}`).toBeCloseTo(token, 0);
      }
    }
    await measure(page, "");
  };

  await check("step 1");
  await fillText(page, KS.fullName, "Ada Lovelace");
  await enterDate(page, "05171990");
  await continueStep(page);
  await chooseRadio(page, "Yes");
  await answerNumber(page, "10");
  await checkOption(page, "Breakdown");
  await check("step 2");
  await continueStep(page);
  await chooseFromSelect(page, "q_body_type", "Wagon");
  await check("step 3");

  expect([...seen].sort()).toEqual(["date", "dropdown", "number", "step button", "text"]);
});
