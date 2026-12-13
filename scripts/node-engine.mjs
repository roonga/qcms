#!/usr/bin/env node
// @ts-check
/**
 * Refuse a gate on a Node below the root `engines.node` floor. `engine-strict` holds the floor at
 * install only, so a gate run on a different Node than the install's would otherwise go green on it.
 */

import { readFileSync } from "node:fs";
import { argv, exit, version } from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT_MANIFEST = fileURLToPath(new URL("../package.json", import.meta.url));

/**
 * @param {string} raw
 * @returns {[number, number, number]}
 */
function parseVersion(raw) {
  const match = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:[-+][0-9A-Za-z.-]*)?$/.exec(raw.trim());
  if (match === null) throw new Error(`not a version: '${raw}'`);
  return [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)];
}

/**
 * @param {[number, number, number]} a
 * @param {[number, number, number]} b
 * @returns {number}
 */
function compare(a, b) {
  for (let index = 0; index < 3; index += 1) {
    const difference = /** @type {number} */ (a[index]) - /** @type {number} */ (b[index]);
    if (difference !== 0) return difference;
  }
  return 0;
}

/**
 * The subset of semver ranges an `engines` field here uses: `||` alternatives of one `>=`, `>`,
 * `^` or exact comparator each. Anything else throws, so an unread range never passes as satisfied.
 *
 * @param {string} running
 * @param {string} range
 * @returns {boolean}
 */
export function satisfiesEngine(running, range) {
  const current = parseVersion(running);
  return range.split("||").some((alternative) => {
    const match = /^\s*(>=|>|\^)?\s*(v?\d+(?:\.\d+){0,2})\s*$/.exec(alternative);
    if (match === null) throw new Error(`cannot read the engines range '${range}'`);
    const floor = parseVersion(/** @type {string} */ (match[2]));
    const order = compare(current, floor);
    if (match[1] === ">=") return order >= 0;
    if (match[1] === ">") return order > 0;
    if (match[1] === "^") return order >= 0 && current[0] === floor[0];
    return order === 0;
  });
}

/**
 * @param {{ running?: string; manifestPath?: string }} [options]
 * @returns {string | undefined} the refusal, or `undefined` when the running Node satisfies the floor
 */
export function nodeEngineRefusal({ running = version, manifestPath = ROOT_MANIFEST } = {}) {
  const manifest = /** @type {{ engines?: { node?: unknown } }} */ (
    JSON.parse(readFileSync(manifestPath, "utf8"))
  );
  const range = manifest.engines?.node;
  if (typeof range !== "string" || range.trim() === "") {
    return `the root package.json declares no engines.node, so the gate cannot check its Node`;
  }
  if (satisfiesEngine(running, range)) return undefined;
  return (
    `Node ${running} is below this repository's engines.node '${range}' (root package.json). ` +
    `A gate run on it is not evidence: switch to a Node that satisfies the floor and re-run.`
  );
}

/**
 * @param {string} gate
 * @param {(line: string) => void} [write]
 * @returns {boolean} whether the gate may proceed
 */
export function assertNodeEngine(
  gate,
  write = (line) => {
    process.stderr.write(`${line}\n`);
  },
) {
  const refusal = nodeEngineRefusal();
  if (refusal === undefined) return true;
  write(`${gate}: refused. ${refusal}`);
  return false;
}

if (argv[1] !== undefined && import.meta.url === pathToFileURL(argv[1]).href) {
  exit(assertNodeEngine(argv[2] ?? "gate") ? 0 : 1);
}
