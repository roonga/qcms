#!/usr/bin/env node
// @ts-check
/** Every suite runs whatever the one before it did, and one that did not run is named as such: a suite skipped by another's red is a silent gap in the gate. */

import { spawnSync } from "node:child_process";
import { argv, exit, stdout } from "node:process";
import { pathToFileURL } from "node:url";

/**
 * @typedef {{ name: string; covers: string; command: string[]; rerun: string }} Suite
 * @typedef {{ suite: Suite; ran: boolean; code: number; signal?: string; why?: string }} SuiteResult
 */

/** @type {Suite[]} */
export const SUITES = [
  {
    name: "turbo run test",
    covers: "every workspace package's own test task, the api e2e project included",
    command: ["pnpm", "exec", "turbo", "run", "test"],
    rerun: "pnpm exec turbo run test",
  },
  {
    name: "test:tooling",
    covers: "the root vitest tooling project",
    command: ["pnpm", "run", "test:tooling"],
    rerun: "pnpm test:tooling",
  },
];

/** A suite that died on one of these stopped because the whole run was being stopped. */
export const ABORTING_SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"];

export const EXIT_USAGE = 64;

/**
 * @param {Suite} suite
 * @returns {{ code: number; signal: string | null }}
 */
function spawnSuite(suite) {
  const [file, ...args] = suite.command;
  const result = spawnSync(file ?? "", args, { stdio: "inherit", windowsHide: true });
  if (result.error !== undefined) {
    return { code: 127, signal: null };
  }
  return { code: result.status ?? 1, signal: result.signal ?? null };
}

/**
 * The first failing suite's code is the run's, so a caller reading an exit code still sees
 * a suite's own verdict rather than a wrapper's.
 *
 * @param {readonly SuiteResult[]} results
 * @returns {number}
 */
export function exitCodeFor(results) {
  for (const result of results) {
    if (!result.ran) return 1;
    if (result.code !== 0) return result.code;
  }
  return 0;
}

/**
 * @param {{ suites?: readonly Suite[]; run?: (suite: Suite) => { code: number; signal: string | null }; out?: (line: string) => void }} [options]
 * @returns {{ code: number; results: SuiteResult[] }}
 */
export function runSuites({ suites = SUITES, run = spawnSuite, out = write } = {}) {
  /** @type {SuiteResult[]} */
  const results = [];
  /** @type {string | undefined} */
  let stopped;

  for (const suite of suites) {
    if (stopped !== undefined) {
      results.push({
        suite,
        ran: false,
        code: 1,
        why: `the run was stopped by ${stopped} before this suite started`,
      });
      continue;
    }
    out("");
    out(`[test] ${suite.name}: ${suite.covers}`);
    const { code, signal } = run(suite);
    if (signal !== null && ABORTING_SIGNALS.includes(signal)) {
      stopped = signal;
      results.push({ suite, ran: true, code: code === 0 ? 1 : code, signal });
      continue;
    }
    results.push({
      suite,
      ran: true,
      code,
      ...(signal === null ? {} : { signal }),
    });
  }

  const code = exitCodeFor(results);
  report(results, code, out);
  return { code, results };
}

/**
 * @param {readonly SuiteResult[]} results
 * @param {number} code
 * @param {(line: string) => void} out
 */
function report(results, code, out) {
  out("");
  out("[test] summary");
  for (const result of results) {
    if (!result.ran) {
      out(`  DID NOT RUN: ${result.suite.name} - ${result.why ?? "it was never started"}`);
      continue;
    }
    if (result.code === 0) {
      out(`  PASSED: ${result.suite.name} - ${result.suite.covers}`);
      continue;
    }
    const how = result.signal === undefined ? `exit ${String(result.code)}` : result.signal;
    out(`  FAILED (${how}): ${result.suite.name} - ${result.suite.covers}`);
  }

  if (code === 0) {
    out(`[test] all ${String(results.length)} suites passed.`);
    return;
  }

  const failed = results.filter((result) => !result.ran || result.code !== 0);
  const skipped = results.filter((result) => !result.ran);
  out(
    `[test] ${String(failed.length)} of ${String(results.length)} suites did not pass.` +
      (skipped.length === 0
        ? " Every suite above was started, so a red one hid none of the others."
        : ` ${String(skipped.length)} never started, so this run says nothing about them.`),
  );
  for (const result of failed) {
    out(`  re-run it alone with: ${result.suite.rerun}`);
  }
}

/** @param {string} line */
function write(line) {
  stdout.write(`${line}\n`);
}

/**
 * @param {readonly string[]} args
 * @returns {number}
 */
export function main(args) {
  if (args.length > 0) {
    write(`run-test-suites takes no arguments (got ${args.join(" ")}).`);
    write("Run one suite directly instead:");
    for (const suite of SUITES) write(`  ${suite.rerun}`);
    return EXIT_USAGE;
  }
  return runSuites().code;
}

if (argv[1] !== undefined && import.meta.url === pathToFileURL(argv[1]).href) {
  exit(main(argv.slice(2)));
}
