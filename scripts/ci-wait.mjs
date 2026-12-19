#!/usr/bin/env node
// @ts-check
/**
 * Blocks on the contexts the `protect-main` ruleset requires and exits on their verdict, with the
 * slice-and-75 contract of `pnpm verify:browser:wait`, so one call per slice is the whole wait.
 */

import { execFileSync } from "node:child_process";
import { argv, exit } from "node:process";
import { pathToFileURL } from "node:url";

export const REPOSITORY = "roonga/qcms";

/** The `protect-main` ruleset's required contexts: the same question the merge asks. */
export const REQUIRED_CONTEXTS = ["verify", "api-e2e", "browser-e2e", "full-stack-e2e"];

/** A required check concluding one of these passes the ruleset. */
export const PASSING_CONCLUSIONS = ["success", "neutral", "skipped"];

export const DEFAULT_SLICE_SECONDS = 540;
export const DEFAULT_POLL_SECONDS = 30;

export const EXIT_PASSED = 0;
export const EXIT_FAILED = 1;
export const EXIT_API_ERROR = 2;
export const EXIT_USAGE = 64;
export const EXIT_STILL_RUNNING = 75;
/** Nothing is still running, yet a required context has no run on the commit at all. */
export const EXIT_NEVER_CREATED = 76;

/**
 * @typedef {{ id: number; name: string; status: string; conclusion: string | null; html_url?: string }} CheckRun
 * @typedef {{ context: string; state: "missing" | "pending" | "passed" | "failed"; conclusion?: string; url?: string }} ContextState
 */

/**
 * The newest run per context decides it: check-run ids grow with creation, so a re-run
 * supersedes the run it replaced instead of racing it.
 *
 * @param {readonly CheckRun[]} runs
 * @param {readonly string[]} [contexts]
 * @returns {ContextState[]}
 */
export function contextStates(runs, contexts = REQUIRED_CONTEXTS) {
  return contexts.map((context) => {
    let newest;
    for (const run of runs) {
      if (run.name === context && (newest === undefined || run.id > newest.id)) newest = run;
    }
    if (newest === undefined) return { context, state: "missing" };
    const url = newest.html_url;
    if (newest.status !== "completed")
      return { context, state: "pending", ...(url ? { url } : {}) };
    const conclusion = newest.conclusion ?? "unknown";
    return {
      context,
      state: PASSING_CONCLUSIONS.includes(conclusion) ? "passed" : "failed",
      conclusion,
      ...(url ? { url } : {}),
    };
  });
}

/**
 * Final means the wait can stop before the slice ends: a red, or every context green. A
 * missing context counts as in flight while any run on the commit is, because an aggregate
 * such as `browser-e2e` is only created once its shards finish. A cancelled newest run is
 * pending while any run is in flight: a body edit or reopen cancels the old run and its
 * replacement has not started yet.
 *
 * @param {readonly ContextState[]} states
 * @param {boolean} sliceEnded
 * @param {boolean} [anyInFlight]
 * @returns {number | undefined}
 */
export function verdict(states, sliceEnded, anyInFlight = false) {
  const failed = states.filter((state) => state.state === "failed");
  if (failed.some((state) => !(anyInFlight && state.conclusion === "cancelled")))
    return EXIT_FAILED;
  if (states.every((state) => state.state === "passed")) return EXIT_PASSED;
  if (!sliceEnded) return undefined;
  if (anyInFlight || states.some((state) => state.state === "pending")) return EXIT_STILL_RUNNING;
  return EXIT_NEVER_CREATED;
}

/**
 * @param {ContextState} state
 * @returns {string}
 */
export function describeState(state) {
  switch (state.state) {
    case "missing":
      return `${state.context}: no run on this commit yet`;
    case "pending":
      return `${state.context}: running`;
    case "passed":
      return `${state.context}: ${state.conclusion ?? "success"}`;
    case "failed":
      return `${state.context}: ${state.conclusion ?? "failed"}${state.url ? ` ${state.url}` : ""}`;
  }
}

/**
 * @param {string[]} args
 * @returns {{ ok: true; ref: string; sliceSeconds: number; pollSeconds: number } | { ok: false; reason: string }}
 */
export function parseArgs(args) {
  let ref;
  let sliceSeconds = DEFAULT_SLICE_SECONDS;
  let pollSeconds = DEFAULT_POLL_SECONDS;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? "";
    if (arg === "--slice" || arg === "--poll") {
      const value = Number(args[index + 1]);
      if (!Number.isInteger(value) || value <= 0) {
        return { ok: false, reason: `${arg} needs a positive whole number of seconds` };
      }
      if (arg === "--slice") sliceSeconds = value;
      else pollSeconds = value;
      index += 1;
    } else if (arg.startsWith("-")) {
      return { ok: false, reason: `unknown option ${arg}` };
    } else if (ref === undefined) {
      ref = arg;
    } else {
      return { ok: false, reason: `one commit only, got ${ref} and ${arg}` };
    }
  }
  if (ref === undefined) return { ok: false, reason: "name the commit to wait on" };
  return { ok: true, ref, sliceSeconds, pollSeconds };
}

/**
 * @param {string} ref
 * @returns {CheckRun[]}
 */
function fetchCheckRuns(ref) {
  const stdout = execFileSync(
    "gh",
    [
      "api",
      "--paginate",
      `repos/${REPOSITORY}/commits/${ref}/check-runs?per_page=100`,
      "--jq",
      ".check_runs[] | {id, name, status, conclusion, html_url}",
    ],
    { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, windowsHide: true },
  );
  return stdout
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => /** @type {CheckRun} */ (JSON.parse(line)));
}

/**
 * @param {string} ref
 * @returns {string}
 */
function resolveSha(ref) {
  if (/^[0-9a-f]{40}$/.test(ref)) return ref;
  return execFileSync("git", ["rev-parse", "--verify", `${ref}^{commit}`], {
    encoding: "utf8",
    windowsHide: true,
  }).trim();
}

/** @param {number} ms */
function sleep(ms) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

/**
 * @param {string[]} args
 * @returns {Promise<number>}
 */
export async function main(args) {
  const parsed = parseArgs(args);
  if (!parsed.ok) {
    console.error(`ci-wait: ${parsed.reason}`);
    console.error("usage: pnpm ci:wait <sha> [--slice <seconds>] [--poll <seconds>]");
    return EXIT_USAGE;
  }
  let sha;
  try {
    sha = resolveSha(parsed.ref);
  } catch {
    console.error(`ci-wait: ${parsed.ref} is not a commit in this checkout; pass the full sha.`);
    return EXIT_USAGE;
  }
  const deadline = Date.now() + parsed.sliceSeconds * 1000;
  console.log(`ci-wait: ${sha}, required ${REQUIRED_CONTEXTS.join(", ")}`);
  /** @type {Map<string, string>} */
  const printed = new Map();
  for (;;) {
    let runs;
    try {
      runs = fetchCheckRuns(sha);
    } catch (error) {
      console.error(`ci-wait: ${error instanceof Error ? error.message : String(error)}`);
      return EXIT_API_ERROR;
    }
    const states = contextStates(runs);
    const anyInFlight = runs.some((run) => run.status !== "completed");
    for (const state of states) {
      const line = describeState(state);
      if (printed.get(state.context) !== line) {
        printed.set(state.context, line);
        console.log(`ci-wait: ${line}`);
      }
    }
    const sliceEnded = Date.now() + parsed.pollSeconds * 1000 > deadline;
    const code = verdict(states, sliceEnded, anyInFlight);
    if (code !== undefined) {
      const headline = {
        [EXIT_PASSED]: "every required context passed",
        [EXIT_FAILED]: "a required context failed",
        [EXIT_STILL_RUNNING]: `slice of ${String(parsed.sliceSeconds)} s ended with CI still running; run it again`,
        [EXIT_NEVER_CREATED]:
          "nothing is running, yet a required context never started on this commit; check the workflow triggers",
      }[code];
      console.log(`ci-wait: EXIT=${String(code)} ${headline ?? ""}`);
      return code;
    }
    await sleep(parsed.pollSeconds * 1000);
  }
}

if (argv[1] !== undefined && import.meta.url === pathToFileURL(argv[1]).href) {
  exit(await main(argv.slice(2)));
}
