import AxeBuilder from "@axe-core/playwright";
import type { Browser, Page } from "@playwright/test";
import { settleTransitions } from "@roonga/qcms-e2e-support/animations";
import { rulesNotRun } from "@roonga/qcms-e2e-support/axe";

import { expect } from "../../../portal/e2e/support/gates.js";

import { createTestAdmin, uniqueAdminEmail } from "./admin-account.js";
import { enrollNewAdmin, warmSignIn } from "./flow.js";
import { waitForHydration } from "./hydration.js";

// Root classes isolate palette measurement; appearance.pw.ts covers the controls and cookies.

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

// heading-order has no WCAG tag; label-content-name-mismatch is excluded by its experimental tag.
// Explicit rule enables bypass those filters. Keep runOnly and rules in one options call:
// AxeBuilder.options replaces accumulated options, including tags set by withTags.
const EXTRA_RULES = {
  "heading-order": { enabled: true },
  "label-content-name-mismatch": { enabled: true },
};

// Exceptions are scoped to state and node so unrelated heading gaps still fail.
// The converse assertion rejects stale entries that could otherwise hide a later regression.
const KNOWN_HEADING_ORDER_GAPS: Readonly<Record<string, readonly string[]>> = {};

const MODES = [
  { name: "light", rootClasses: [] as readonly string[] },
  { name: "dark", rootClasses: ["dark"] },
  { name: "high-contrast", rootClasses: ["hc"] },
  { name: "high-contrast, dark field", rootClasses: ["dark", "hc"] },
] as const;

export async function expectNoViolations(page: Page, state: string): Promise<void> {
  // Wait for hydration before evaluate: a dev-server reload destroys its execution context.
  await waitForHydration(page);
  // Next streams a route's metadata, so the title can land after the screen is interactive.
  await expect(page, `the ${state} state names its browser tab`).not.toHaveTitle("");
  const original = await page.evaluate(() => document.documentElement.className);
  const originalScroll = await page.evaluate(() => window.scrollY);
  try {
    for (const mode of MODES) {
      await page.evaluate(
        (rootClasses) => {
          for (const candidate of ["light", "dark", "hc"]) {
            document.documentElement.classList.remove(candidate);
          }
          for (const candidate of rootClasses) document.documentElement.classList.add(candidate);
        },
        mode.rootClasses as readonly string[],
      );
      await settleTransitions(page);
      // Sticky navigation can transiently overlap scrolled controls during axe target-size hit-testing.
      // Measure at the top to exclude reading-position overlap while retaining permanently covered targets.
      await page.evaluate(() => {
        window.scrollTo(0, 0);
      });

      const results = await new AxeBuilder({ page })
        .exclude("nextjs-portal")
        .options({ runOnly: { type: "tag", values: TAGS }, rules: EXTRA_RULES })
        .analyze();

      expect(
        rulesNotRun(results, Object.keys(EXTRA_RULES)),
        `axe did not load these rules on the ${state} state in ${mode.name}: the tag selection alone drops them, so EXTRA_RULES is what puts them in the run and it is not reaching axe`,
      ).toEqual([]);

      const allowed = KNOWN_HEADING_ORDER_GAPS[state] ?? [];
      const violations = results.violations.filter(
        (v) =>
          v.id !== "heading-order" ||
          v.nodes.some((node) => !allowed.includes(node.target.join(" "))),
      );

      expect(
        violations.map(
          (v) =>
            `${v.id}: ${v.help} [${v.nodes
              .map((node) => `${node.target.join(" ")} - ${node.failureSummary ?? ""}`)
              .join(" | ")}]`,
        ),
        `axe violations on the ${state} state in ${mode.name}`,
      ).toEqual([]);

      // A stale exception would silently excuse a future regression on the same node.
      const violatingNodes = new Set(
        results.violations
          .filter((v) => v.id === "heading-order")
          .flatMap((v) => v.nodes.map((node) => node.target.join(" "))),
      );
      expect(
        allowed.filter((target) => !violatingNodes.has(target)),
        `stale KNOWN_HEADING_ORDER_GAPS entries for the ${state} state in ${mode.name}: these nodes no longer raise heading-order, so delete them from the register rather than leaving a mute armed`,
      ).toEqual([]);
    }
  } finally {
    await page.evaluate(
      ({ className, scrollY }) => {
        document.documentElement.className = className;
        window.scrollTo(0, scrollY);
      },
      { className: original, scrollY: originalScroll },
    );
  }
}

/** Creates and enrolls this file's own site administrator, returning its TOTP secret. */
export async function enrolledSweepAdmin(
  browser: Browser,
  label: string,
): Promise<{ readonly email: string; readonly secret: string }> {
  const email = uniqueAdminEmail(label);
  await createTestAdmin(email, { siteAdministrator: true });
  const page = await browser.newPage();
  try {
    await warmSignIn(page);
    return { email, secret: await enrollNewAdmin(page, email) };
  } finally {
    await page.close();
  }
}
