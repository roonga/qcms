#!/usr/bin/env node
// @ts-check
/**
 * Divides the browser suite into shards of equal measured duration. Playwright's `--shard`
 * balances the number of tests in project-then-file order, and this suite's per-test cost is
 * far from uniform, so the admin files land together and the last shards run twice as long.
 */

import { readdirSync, readFileSync } from "node:fs";
import { argv, env, stdin, stdout } from "node:process";
import { pathToFileURL } from "node:url";

const REPO_ROOT = new URL("../", import.meta.url);

/** The spec trees the `browser-e2e` matrix divides. */
export const SPEC_ROOTS = ["apps/portal/e2e", "apps/admin/e2e"];

export const WEIGHTS_PATH = "tooling/browser-shard-weights.json";

const SPEC_SUFFIX = ".pw.ts";

/**
 * @param {string} relativeDir
 * @param {URL} root
 * @param {string[]} found
 * @returns {void}
 */
function collectSpecs(relativeDir, root, found) {
  for (const entry of readdirSync(new URL(`${relativeDir}/`, root), { withFileTypes: true })) {
    const relative = `${relativeDir}/${entry.name}`;
    if (entry.isDirectory()) collectSpecs(relative, root, found);
    else if (entry.name.endsWith(SPEC_SUFFIX)) found.push(relative);
  }
}

/**
 * Every spec file on disk, repository-relative, so a spec nobody measured is still assigned.
 *
 * @param {URL} [root]
 * @returns {string[]}
 */
export function listSpecs(root = REPO_ROOT) {
  /** @type {string[]} */
  const found = [];
  for (const specRoot of SPEC_ROOTS) collectSpecs(specRoot, root, found);
  return found.sort((left, right) => left.localeCompare(right));
}

/**
 * @param {URL} [root]
 * @returns {Record<string, number>}
 */
export function readWeights(root = REPO_ROOT) {
  const parsed = JSON.parse(readFileSync(new URL(WEIGHTS_PATH, root), "utf8"));
  return parsed.specs;
}

/**
 * An unmeasured spec is assumed typical, so the fallback tracks the suite rather than
 * standing as a constant that goes stale.
 *
 * @param {Record<string, number>} weights
 * @returns {number}
 */
export function defaultSeconds(weights) {
  const values = Object.values(weights).sort((left, right) => left - right);
  return values[Math.floor(values.length / 2)] ?? 1;
}

/**
 * @typedef {{ specs: string[]; seconds: number }} ShardBin
 */

/**
 * Longest-processing-time first: the greedy bound holds the slowest bin within 4/3 of the
 * optimum, and the slowest spec file here is a small fraction of one shard.
 *
 * @param {{ specs: readonly string[]; weights: Record<string, number>; total: number }} plan
 * @returns {ShardBin[]}
 */
export function partitionSpecs({ specs, weights, total }) {
  const fallback = defaultSeconds(weights);
  const ordered = [...specs].sort(
    (left, right) =>
      (weights[right] ?? fallback) - (weights[left] ?? fallback) || left.localeCompare(right),
  );
  /** @type {ShardBin[]} */
  const bins = Array.from({ length: total }, () => ({ specs: [], seconds: 0 }));
  for (const spec of ordered) {
    const lightest = bins.reduce((best, bin) => (bin.seconds < best.seconds ? bin : best));
    lightest.specs.push(spec);
    lightest.seconds += weights[spec] ?? fallback;
  }
  for (const bin of bins) bin.specs.sort((left, right) => left.localeCompare(right));
  return bins;
}

/**
 * @param {readonly string[]} specs
 * @param {string} scope
 * @returns {string[]}
 */
export function scopedSpecs(specs, scope) {
  if (scope === "all") return [...specs];
  if (scope === "admin") return specs.filter((spec) => spec.startsWith("apps/admin/"));
  throw new Error(`QCMS_BROWSER_SHARD_SCOPE expects "all" or "admin", got "${scope}"`);
}

/**
 * @param {string} value
 * @returns {{ index: number; total: number }}
 */
export function parseShard(value) {
  const match = /^([1-9][0-9]*)\/([1-9][0-9]*)$/.exec(value.trim());
  if (match === null) {
    throw new Error(`QCMS_BROWSER_SHARD expects <index>/<total>, both 1-based, got "${value}"`);
  }
  const index = Number(match[1]);
  const total = Number(match[2]);
  if (index > total) {
    throw new Error(`QCMS_BROWSER_SHARD index ${String(index)} exceeds total ${String(total)}`);
  }
  return { index, total };
}

/**
 * Anchored at the path separator and the end, so `rail.pw.ts` never also ignores
 * `rail-every-screen.pw.ts`, and both path separators match on either platform.
 *
 * @param {string} spec
 * @returns {RegExp}
 */
export function specPattern(spec) {
  const escaped = spec.replaceAll(/[\\^$.*+?()[\]{}|]/gu, "\\$&");
  return new RegExp(`(^|[\\\\/])${escaped.replaceAll("/", "[\\\\/]")}$`, "u");
}

/**
 * @typedef {{ ignore: RegExp[]; summary: string }} BrowserShard
 */

/**
 * The `testIgnore` for this shard, or undefined when the run is not sharded.
 *
 * @param {Record<string, string | undefined>} [environment]
 * @param {URL} [root]
 * @returns {BrowserShard | undefined}
 */
export function browserShard(environment = env, root = REPO_ROOT) {
  const raw = environment.QCMS_BROWSER_SHARD;
  if (raw === undefined || raw === "") return undefined;
  const { index, total } = parseShard(raw);
  const scope = environment.QCMS_BROWSER_SHARD_SCOPE ?? "all";
  const weights = readWeights(root);
  const all = listSpecs(root);
  const specs = scopedSpecs(all, scope);
  const mine = partitionSpecs({ specs, weights, total })[index - 1];
  if (mine === undefined || mine.specs.length === 0) {
    throw new Error(`browser shard ${raw} (scope ${scope}) holds no spec file`);
  }
  const keep = new Set(mine.specs);
  const unmeasured = specs.filter((spec) => weights[spec] === undefined).length;
  return {
    ignore: all.filter((spec) => !keep.has(spec)).map(specPattern),
    summary:
      `browser shard ${raw} (scope ${scope}): ${String(mine.specs.length)} of ` +
      `${String(specs.length)} spec files, about ${(mine.seconds / 60).toFixed(1)} minutes` +
      (unmeasured > 0 ? `, ${String(unmeasured)} unmeasured` : ""),
  };
}

const REPORTED_TEST =
  /\[[a-z-]+\]\s+›\s+(\S+\.pw\.ts):\d+:\d+\s+›\s+.*?\((\d+(?:\.\d+)?)(ms|s|m)\)\s*$/u;

/**
 * Totals the `list` reporter's per-test durations per spec file, across every project, from
 * the shard logs of one green run. One spec file is one unit of work, so the projects it
 * runs in sum into a single weight.
 *
 * @param {string} log
 * @param {Record<string, number>} [into]
 * @returns {Record<string, number>}
 */
export function weighLog(log, into = {}) {
  /** @type {Record<string, number>} */
  const seconds = { ...into };
  for (const line of log.split(/\r?\n/u)) {
    const match = REPORTED_TEST.exec(line);
    if (match === null) continue;
    const [, spec = "", amount = "0", unit = "s"] = match;
    const value = Number(amount);
    const scaled = unit === "ms" ? value / 1000 : unit === "m" ? value * 60 : value;
    seconds[spec] = (seconds[spec] ?? 0) + scaled;
  }
  return seconds;
}

/**
 * @param {Record<string, number>} seconds
 * @returns {string}
 */
export function weightsDocument(seconds) {
  const specs = Object.fromEntries(
    Object.entries(seconds)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([spec, value]) => [spec, Math.max(1, Math.round(value))]),
  );
  return `${JSON.stringify({ specs }, undefined, 2)}\n`;
}

/**
 * @returns {Promise<void>}
 */
async function main() {
  if (argv[2] === "--weigh") {
    const chunks = [];
    for await (const chunk of stdin) chunks.push(chunk);
    stdout.write(weightsDocument(weighLog(Buffer.concat(chunks).toString("utf8"))));
    return;
  }
  const { total } = parseShard(argv[2] ?? "1/1");
  const scope = argv[3] ?? "all";
  const weights = readWeights();
  const specs = scopedSpecs(listSpecs(), scope);
  const bins = partitionSpecs({ specs, weights, total });
  bins.forEach((bin, at) => {
    stdout.write(
      `shard ${String(at + 1)}/${String(total)}: ${String(bin.specs.length)} files, ` +
        `${(bin.seconds / 60).toFixed(1)} minutes\n`,
    );
  });
}

if (argv[1] !== undefined && import.meta.url === pathToFileURL(argv[1]).href) {
  await main();
}
