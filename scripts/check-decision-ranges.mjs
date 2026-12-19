#!/usr/bin/env node
// @ts-check
/**
 * Prose repeats the ADR, SEC and rule ranges in several places, and each copy goes stale when a
 * decision is added. The upper bound of each series is derived from its one source and every
 * hand-written range starting at 1 must match it.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { argv } from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

import { definedAdrs } from "./check-adr-citations.mjs";
import { trackedFilesUnder } from "./tracked-files.mjs";
import { VENDORED_SOURCE_PATTERN } from "./vendored-source.mjs";

const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));

export const SOURCES = {
  ADR: "docs/adr/README.md",
  SEC: "docs/SECURITY_DESIGN.md",
  R: "PROJECT_INSTRUCTIONS.md",
};

const TEXT_FILES = /\.(md|markdown|ts|tsx|mts|cts|js|jsx|mjs|cjs|ya?ml|sh|html)$/i;

/** `plan/` drafts are proposals written against the numbering of their day. */
const EXCLUDED = [/^plan\//, VENDORED_SOURCE_PATTERN];

/**
 * Records that are right because they are frozen in time. Each entry argues for itself.
 *
 * @type {ReadonlyMap<string, string>}
 */
export const ALLOWLIST = new Map([
  [
    "docs/features/040-security-review-hardening.md",
    "the work order scopes task 040 to the SEC set that existed when it was written",
  ],
  ["docs/security-review-2026-08-14.md", "a dated record of what that review checked"],
  ["docs/admin-constraints.md", "names the SEC set task 040 verified, not the current count"],
  ["docs/portal-constraints.md", "names the SEC set task 040 verified, not the current count"],
]);

/**
 * A range that starts at 1, in the hyphen, en dash, ellipsis and "to" forms in use, with the
 * series prefix optionally repeated on the upper bound.
 */
const RANGE =
  /\b(ADR-|SEC-|R)0*1\s*(?:\.\.\.|…|–|-|\sto\s)\s*(?:(?:ADR-|SEC-|R)\s*)?0*(\d{1,3})\b/g;

/**
 * @param {string} text
 * @returns {number}
 */
export function highestSec(text) {
  let highest = 0;
  for (const line of text.split("\n")) {
    if (!/^#{2,4} /.test(line)) continue;
    for (const match of line.matchAll(/\bSEC-(\d{1,3})\b/g)) {
      highest = Math.max(highest, Number(match[1]));
    }
  }
  return highest;
}

/**
 * @param {string} text
 * @returns {number}
 */
export function highestRule(text) {
  let highest = 0;
  for (const match of text.matchAll(/^- \*\*R(\d{1,2}):\*\*/gm)) {
    highest = Math.max(highest, Number(match[1]));
  }
  return highest;
}

/**
 * @param {string} text
 * @returns {number}
 */
export function highestAdr(text) {
  return Math.max(0, ...[...definedAdrs(text)].map(Number));
}

/**
 * @param {string} text
 * @param {{ ADR: number; SEC: number; R: number }} bounds
 * @returns {{ line: number; found: string; series: "ADR" | "SEC" | "R"; says: number; should: number }[]}
 */
export function staleRanges(text, bounds) {
  const stale = [];
  const lines = text.split("\n");
  for (const [index, line] of lines.entries()) {
    for (const match of line.matchAll(RANGE)) {
      const prefix = match[1] ?? "";
      const series = /** @type {"ADR" | "SEC" | "R"} */ (prefix.replace(/-$/, ""));
      const says = Number(match[2]);
      const upperPrefix = /(ADR-|SEC-|R)\s*0*\d+$/.exec(match[0])?.[1];
      if (upperPrefix !== undefined && upperPrefix !== prefix) continue;
      if (says !== bounds[series]) {
        stale.push({ line: index + 1, found: match[0], series, says, should: bounds[series] });
      }
    }
  }
  return stale;
}

export function main() {
  const read = (/** @type {string} */ path) => readFileSync(join(REPO_ROOT, path), "utf8");
  const bounds = {
    ADR: highestAdr(read(SOURCES.ADR)),
    SEC: highestSec(read(SOURCES.SEC)),
    R: highestRule(read(SOURCES.R)),
  };
  for (const [series, bound] of Object.entries(bounds)) {
    if (bound === 0) {
      const source = SOURCES[/** @type {keyof typeof SOURCES} */ (series)];
      console.error(
        `check-decision-ranges: no ${series} decisions found in ${source}; has it moved?`,
      );
      return 1;
    }
  }

  const files = trackedFilesUnder(REPO_ROOT, { match: TEXT_FILES }).filter(
    (file) => !EXCLUDED.some((pattern) => pattern.test(file)) && !ALLOWLIST.has(file),
  );
  const failures = [];
  for (const file of files) {
    let text;
    try {
      text = read(file);
    } catch {
      continue;
    }
    for (const entry of staleRanges(text, bounds)) {
      failures.push(
        `  ${file}:${String(entry.line)}  says "${entry.found}", the ${entry.series} series ends at ${String(entry.should)}`,
      );
    }
  }

  if (failures.length > 0) {
    console.error("check-decision-ranges: hand-written range(s) disagree with their source:\n");
    for (const line of failures) console.error(line);
    console.error(
      [
        "",
        `Sources: ADR ${SOURCES.ADR}, SEC ${SOURCES.SEC} (section headings), R ${SOURCES.R}.`,
        "A record frozen in time belongs in ALLOWLIST in scripts/check-decision-ranges.mjs, with its reason.",
        "",
      ].join("\n"),
    );
    return 1;
  }
  console.log(
    `check-decision-ranges: OK - ranges across ${String(files.length)} tracked files match ` +
      `ADR ${String(bounds.ADR)}, SEC ${String(bounds.SEC)} and R ${String(bounds.R)}.`,
  );
  return 0;
}

if (argv[1] !== undefined && import.meta.url === pathToFileURL(argv[1]).href) {
  process.exit(main());
}
