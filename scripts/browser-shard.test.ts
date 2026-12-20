import { existsSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  browserShard,
  defaultSeconds,
  listSpecs,
  parseShard,
  partitionSpecs,
  readWeights,
  scopedSpecs,
  specPattern,
  weighLog,
  weightsDocument,
  WEIGHTS_PATH,
} from "./browser-shard.mjs";

const REPO_ROOT = new URL("../", import.meta.url);

/** Any clone's parent folder would do; these cases are about the pattern, not the location. */
const CHECKOUT = "/checkout";

describe("reading the shard out of its environment variable", () => {
  it("takes a one-based index over a total", () => {
    expect(parseShard("3/5")).toEqual({ index: 3, total: 5 });
    expect(parseShard(" 1/1 ")).toEqual({ index: 1, total: 1 });
  });

  it("refuses a shape Playwright's own flag would also refuse", () => {
    expect(() => parseShard("3")).toThrow(/<index>\/<total>/);
    expect(() => parseShard("0/5")).toThrow(/<index>\/<total>/);
    expect(() => parseShard("1/0")).toThrow(/<index>\/<total>/);
    expect(() => parseShard("a/b")).toThrow(/<index>\/<total>/);
  });

  it("refuses an index past the total, which would silently run nothing", () => {
    expect(() => parseShard("6/5")).toThrow(/exceeds total/);
  });
});

describe("the pattern that excludes one spec file", () => {
  it("matches the file it names, under any directory prefix", () => {
    const pattern = specPattern("apps/admin/e2e/rail.pw.ts");
    expect(pattern.test(`${CHECKOUT}/apps/admin/e2e/rail.pw.ts`)).toBe(true);
    expect(pattern.test(`${CHECKOUT}/apps/admin/e2e/rail.pw.ts`.replaceAll("/", "\\"))).toBe(true);
  });

  it("does not match a longer name that starts the same way", () => {
    const pattern = specPattern("apps/admin/e2e/rail.pw.ts");
    expect(pattern.test(`${CHECKOUT}/apps/admin/e2e/rail-every-screen.pw.ts`)).toBe(false);
    expect(pattern.test(`${CHECKOUT}/apps/admin/e2e/account-rail.pw.ts`)).toBe(false);
  });

  it("treats the dots as dots rather than as any character", () => {
    expect(
      specPattern("apps/admin/e2e/rail.pw.ts").test(`${CHECKOUT}/apps/admin/e2e/railXpwYts`),
    ).toBe(false);
  });
});

describe("the fallback weight for a spec nobody has measured", () => {
  it("is the median of the measured ones, so it tracks the suite", () => {
    expect(defaultSeconds({ a: 1, b: 7, c: 100 })).toBe(7);
    expect(defaultSeconds({})).toBe(1);
  });
});

describe("splitting the spec files by measured duration", () => {
  const weights = readWeights();
  const specs = listSpecs();

  it("gives every spec file to exactly one shard", () => {
    for (const total of [1, 2, 3, 5, 8]) {
      const assigned = partitionSpecs({ specs, weights, total }).flatMap((bin) => bin.specs);
      expect(new Set(assigned).size, `total ${String(total)} duplicated a spec`).toBe(
        assigned.length,
      );
      expect([...assigned].sort((left, right) => left.localeCompare(right))).toEqual(specs);
    }
  });

  it("leaves no shard empty, which would be a leg that tested nothing", () => {
    for (const bin of partitionSpecs({ specs, weights, total: 5 })) {
      expect(bin.specs.length).toBeGreaterThan(0);
      expect(bin.seconds).toBeGreaterThan(0);
    }
  });

  it("keeps the slowest shard close to the mean, which is the whole point", () => {
    const bins = partitionSpecs({ specs, weights, total: 5 });
    const mean = bins.reduce((sum, bin) => sum + bin.seconds, 0) / bins.length;
    const slowest = Math.max(...bins.map((bin) => bin.seconds));
    expect(slowest).toBeLessThan(mean * 1.1);
  });

  it("is deterministic, so two shards of one matrix agree on the split", () => {
    expect(partitionSpecs({ specs, weights, total: 5 })).toEqual(
      partitionSpecs({ specs: [...specs].reverse(), weights, total: 5 }),
    );
  });

  it("still assigns a spec file no weight names", () => {
    const bins = partitionSpecs({
      specs: ["apps/admin/e2e/brand-new.pw.ts", ...specs],
      weights,
      total: 5,
    });
    expect(bins.flatMap((bin) => bin.specs)).toContain("apps/admin/e2e/brand-new.pw.ts");
  });
});

describe("the measured weights stay in step with the spec files on disk", () => {
  it("names only spec files that still exist, so a rename fails here", () => {
    const missing = Object.keys(readWeights()).filter(
      (spec) => !existsSync(new URL(spec, REPO_ROOT)),
    );
    expect(missing, `${WEIGHTS_PATH} names spec files that are gone`).toEqual([]);
  });

  it("finds the spec trees the matrix divides", () => {
    const specs = listSpecs();
    expect(specs.filter((spec) => spec.startsWith("apps/admin/e2e/")).length).toBeGreaterThan(50);
    expect(specs.filter((spec) => spec.startsWith("apps/portal/e2e/")).length).toBeGreaterThan(50);
    expect(specs.every((spec) => spec.endsWith(".pw.ts"))).toBe(true);
  });
});

describe("narrowing the split to the admin specs", () => {
  it("drops the portal trees the admin-only lane does not run", () => {
    const scoped = scopedSpecs(
      ["apps/admin/e2e/rail.pw.ts", "apps/portal/e2e/consent.pw.ts"],
      "admin",
    );
    expect(scoped).toEqual(["apps/admin/e2e/rail.pw.ts"]);
  });

  it("refuses a scope it does not know rather than running everything", () => {
    expect(() => scopedSpecs([], "portal")).toThrow(/"all" or "admin"/);
  });
});

describe("what the Playwright config reads", () => {
  it("is nothing at all for an unsharded run", () => {
    expect(browserShard({})).toBeUndefined();
    expect(browserShard({ QCMS_BROWSER_SHARD: "" })).toBeUndefined();
  });

  it("ignores every spec file outside this shard, and none inside it", () => {
    const specs = listSpecs();
    const mine = partitionSpecs({ specs, weights: readWeights(), total: 5 })[2]?.specs ?? [];
    const shard = browserShard({ QCMS_BROWSER_SHARD: "3/5" });
    expect(shard).toBeDefined();
    const ignored = specs.filter((spec) =>
      shard?.ignore.some((pattern) => pattern.test(`${CHECKOUT}/${spec}`)),
    );
    expect(mine.length).toBeGreaterThan(0);
    expect(ignored).toEqual(specs.filter((spec) => !mine.includes(spec)));
  });

  it("ignores the portal trees too when the scope is the admin specs", () => {
    const shard = browserShard({ QCMS_BROWSER_SHARD: "1/5", QCMS_BROWSER_SHARD_SCOPE: "admin" });
    expect(
      shard?.ignore.some((pattern) => pattern.test(`${CHECKOUT}/apps/portal/e2e/consent.pw.ts`)),
    ).toBe(true);
  });

  it("says which shard it is and how long it should take", () => {
    expect(browserShard({ QCMS_BROWSER_SHARD: "2/5" })?.summary).toMatch(
      /^browser shard 2\/5 \(scope all\): \d+ of \d+ spec files, about \d+\.\d minutes(, \d+ unmeasured)?$/,
    );
  });
});

describe("weighing a green run's shard logs", () => {
  const LOG = [
    "  ✓  1 [admin-chromium] › apps/admin/e2e/rail.pw.ts:7:3 › shows the rail (12s)",
    "  ✓  2 [mobile-chromium] › apps/portal/e2e/consent.pw.ts:9:3 › asks once (500ms)",
    "  ✓  3 [desktop-chromium] › apps/portal/e2e/consent.pw.ts:9:3 › asks once (1500ms)",
    "  ✓  4 [admin-chromium] › apps/admin/e2e/rail.pw.ts:9:3 › keeps it (1m)",
    "Running 4 tests using 1 worker",
  ].join("\n");

  it("totals every project's time against the one spec file", () => {
    expect(weighLog(LOG)).toEqual({
      "apps/admin/e2e/rail.pw.ts": 72,
      "apps/portal/e2e/consent.pw.ts": 2,
    });
  });

  it("adds a second log to the first", () => {
    expect(weighLog(LOG, weighLog(LOG))["apps/portal/e2e/consent.pw.ts"]).toBe(4);
  });

  it("writes the committed shape: whole seconds, one spec per key, sorted", () => {
    expect(weightsDocument(weighLog(LOG))).toBe(
      `${JSON.stringify(
        {
          specs: {
            "apps/admin/e2e/rail.pw.ts": 72,
            "apps/portal/e2e/consent.pw.ts": 2,
          },
        },
        undefined,
        2,
      )}\n`,
    );
  });

  it("never writes a zero, which would make a spec free to add", () => {
    expect(weightsDocument({ "apps/admin/e2e/tiny.pw.ts": 0.2 })).toContain(
      '"apps/admin/e2e/tiny.pw.ts": 1',
    );
  });
});
