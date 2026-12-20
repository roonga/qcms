/**
 * A bounded `pass()` claims one batch of the outbox the whole browser suite shares, so a case
 * asserting on outbox state after one carries a hidden budget. The call sites below are derived
 * from the specs, and each one is a decision written down rather than a default.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { trackedFilesUnder } from "./tracked-files.mjs";

const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));

const OPS_HELPER = "apps/admin/e2e/support/ops.ts";

/** Every spec of a browser suite that writes to the shared outbox. */
const SUITE_ROOTS = ["apps/admin/e2e", "apps/portal/e2e"];

/**
 * Why a bounded pass is still correct here, per file, with the number of call sites it covers.
 * Converting one to `sweep()` deletes or decrements its row; a new one fails until it has a reason.
 */
const SINGLE_PASS_EXEMPT: Readonly<
  Record<string, { readonly passes: number; readonly reason: string }>
> = {
  "apps/admin/e2e/a11y-axe-publish.pw.ts": {
    passes: 1,
    reason:
      "A redelivery pass over the one delivery this case itself queued, which fits one batch; the backlog ahead of it is outbox events, not deliveries.",
  },
  "apps/admin/e2e/responses-ops.pw.ts": {
    passes: 2,
    reason:
      "Two redelivery passes, each over the deliveries this case queued a line earlier, both inside one batch.",
  },
};

function read(relative: string): string {
  return readFileSync(join(REPO_ROOT, relative), "utf8");
}

/** The specs that open a deliverer: only those can take a pass at all. */
function deliveringSpecs(): readonly string[] {
  const specs: string[] = [];
  for (const root of SUITE_ROOTS) {
    for (const relative of trackedFilesUnder(join(REPO_ROOT, root), { match: /\.pw\.ts$/u })) {
      const path = `${root}/${relative}`;
      if (read(path).includes("openDeliverer")) specs.push(path);
    }
  }
  return specs.sort();
}

/** The bounded-pass call sites, by file. A sweep is not one: it drains until nothing is due. */
function singlePassSites(): ReadonlyMap<string, number> {
  const sites = new Map<string, number>();
  for (const path of deliveringSpecs()) {
    const count = [...read(path).matchAll(/\.pass\(/gu)].length;
    if (count > 0) sites.set(path, count);
  }
  return sites;
}

describe("no admin or portal e2e case asserts after a single bounded outbox pass", () => {
  const specs = deliveringSpecs();
  const sites = singlePassSites();

  it("reads the suites and the helper (the derivation is not vacuous)", () => {
    expect(trackedFilesUnder(join(REPO_ROOT, "apps/admin/e2e")).length).toBeGreaterThan(5);
    expect(specs.length).toBeGreaterThan(0);
    const helper = read(OPS_HELPER);
    expect(helper).toContain("sweep:");
    expect(helper).toContain("pass:");
  });

  it("gives every bounded pass a recorded reason, with the number of call sites it covers", () => {
    const undecided = [...sites]
      .filter(([path, count]) => {
        const exempt = SINGLE_PASS_EXEMPT[path];
        return exempt === undefined || exempt.passes !== count || exempt.reason.trim() === "";
      })
      .map(([path, count]) => `${path} (${String(count)} call site(s))`);
    expect(
      undecided,
      "a spec takes a bounded `deliverer.pass()`, whose claim is capped at one batch of the " +
        "outbox the whole suite shares. Use `sweep()` from apps/admin/e2e/support/ops.ts, which " +
        "drains everything due, or record in SINGLE_PASS_EXEMPT why one batch is enough here",
    ).toEqual([]);
  });

  it("names no spec that has none, so a conversion deletes its row", () => {
    const stale = Object.keys(SINGLE_PASS_EXEMPT).filter((path) => !sites.has(path));
    expect(stale, "SINGLE_PASS_EXEMPT names a spec with no bounded pass left").toEqual([]);
  });
});
