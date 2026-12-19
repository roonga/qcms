import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  ALLOWLIST,
  SOURCES,
  highestAdr,
  highestRule,
  highestSec,
  staleRanges,
} from "./check-decision-ranges.mjs";

const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));
const GATE = fileURLToPath(new URL("check-decision-ranges.mjs", import.meta.url));

/** Assembled at runtime: a literal range in this file would be scanned by the gate itself. */
function range(start: string, separator: string, end: string): string {
  return `${start}${separator}${end}`;
}

const BOUNDS = { ADR: 47, SEC: 18, R: 8 };

describe("staleRanges", () => {
  it("flags a stale range in each series, in each form in use", () => {
    const text = [
      `the records (${range("ADR-01", "…", "44")})`,
      `controls ${range("SEC-1", " to ", "SEC-13")}`,
      `rules ${range("R1", "–", "R7")} and ${range("R1", "-", "R6")}`,
      `decisions ${range("SEC-1", "...", "17")}`,
    ].join("\n");

    expect(staleRanges(text, BOUNDS)).toEqual([
      { line: 1, found: range("ADR-01", "…", "44"), series: "ADR", says: 44, should: 47 },
      { line: 2, found: range("SEC-1", " to ", "SEC-13"), series: "SEC", says: 13, should: 18 },
      { line: 3, found: range("R1", "–", "R7"), series: "R", says: 7, should: 8 },
      { line: 3, found: range("R1", "-", "R6"), series: "R", says: 6, should: 8 },
      { line: 4, found: range("SEC-1", "...", "17"), series: "SEC", says: 17, should: 18 },
    ]);
  });

  it("passes ranges that match and ignores ranges that do not start at 1", () => {
    const text = [
      range("ADR-01", "…", "47"),
      range("SEC-1", "…", "SEC-18"),
      range("R1", "–", "R8"),
      range("SEC-3", " to ", "SEC-7"),
      range("ADR-1", "-", "SEC-4"),
    ].join("\n");

    expect(staleRanges(text, BOUNDS)).toEqual([]);
  });
});

describe("derived bounds", () => {
  it("reads each series' upper bound from its source", () => {
    expect(highestAdr(`| ADR-01 | a |\n| ADR-12 | b |\nprose ${"ADR"}-99\n`)).toBe(12);
    expect(highestSec("## 2. Something - SEC-4\n### 8e. Other - SEC-18\nprose SEC-40\n")).toBe(18);
    expect(highestRule("- **R1:** one\n- **R8:** eight\nR12 in prose\n")).toBe(8);
  });

  it("finds a non-empty series in each real source", () => {
    const read = (path: string) => readFileSync(`${REPO_ROOT}/${path}`, "utf8");
    expect(highestAdr(read(SOURCES.ADR))).toBeGreaterThan(40);
    expect(highestSec(read(SOURCES.SEC))).toBeGreaterThan(15);
    expect(highestRule(read(SOURCES.R))).toBeGreaterThan(6);
  });

  it("gives every allowlisted file a reason", () => {
    for (const reason of ALLOWLIST.values()) expect(reason.length).toBeGreaterThan(20);
    expect(ALLOWLIST.has("docs/security-review-2026-08-14.md")).toBe(true);
  });
});

describe("the gate on this repository", () => {
  it("passes, so the stale prose it found has been fixed", () => {
    const result = spawnSync(process.execPath, [GATE], { cwd: REPO_ROOT, encoding: "utf8" });
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
  });
});
