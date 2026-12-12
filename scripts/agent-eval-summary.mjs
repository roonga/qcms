#!/usr/bin/env node
// @ts-check
/**
 * The job summary of `.github/workflows/agent-eval.yml`. It reads a run's `results.json` through
 * `baselineFrom`, so only whitelisted ids and numbers reach the page, never reply text.
 */

import { existsSync, readFileSync } from "node:fs";
import { argv, exit, stderr, stdout } from "node:process";
import { pathToFileURL } from "node:url";

import { baselineFrom, charged } from "./agent-eval-compare.mjs";

export const USAGE =
  "usage: node scripts/agent-eval-summary.mjs [results.json] --eval-exit <n> [--check-note <text>] [--cap <n>]";

/** What each exit code of `scripts/agent-eval.mjs` means. */
export const EXIT_MEANINGS = /** @type {Record<string, string>} */ ({
  0: "every repetition passed",
  1: "a repetition failed",
  2: "the run did not start: no key, or an option it refused",
  3: "the token cap stopped the run before every repetition ran",
});

/** @param {string} value */
function cell(value) {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll("|", "\\|")
    .replaceAll("`", "'")
    .replaceAll(/[<>]/gu, "")
    .replaceAll(/\s+/gu, " ");
}

/** @param {number | null} value */
function percent(value) {
  return value === null ? "n/a" : `${(value * 100).toFixed(0)}%`;
}

/** @param {number | null} value */
function whole(value) {
  return value === null ? "n/a" : Math.round(value).toLocaleString("en-US");
}

/**
 * @param {readonly string[]} args
 * @returns {{ results?: string; evalExit: string; checkNote?: string; cap?: number }}
 */
export function parseArgs(args) {
  /** @type {{ results?: string; evalExit?: string; checkNote?: string; cap?: number }} */
  const parsed = {};
  const remaining = [...args];
  while (remaining.length > 0) {
    const arg = /** @type {string} */ (remaining.shift());
    if (arg === "--eval-exit") {
      parsed.evalExit = remaining.shift() ?? "";
    } else if (arg === "--check-note") {
      parsed.checkNote = remaining.shift() ?? "";
    } else if (arg === "--cap") {
      const cap = Number(remaining.shift());
      if (!Number.isInteger(cap) || cap < 1) {
        throw new Error("--cap requires a whole number above zero");
      }
      parsed.cap = cap;
    } else if (arg.startsWith("--")) {
      throw new Error(`unknown option: ${arg}`);
    } else if (parsed.results === undefined) {
      parsed.results = arg;
    } else {
      throw new Error(`unexpected argument: ${arg}`);
    }
  }
  if (parsed.evalExit === undefined || parsed.evalExit === "") {
    throw new Error("--eval-exit is required");
  }
  return { ...parsed, evalExit: parsed.evalExit };
}

/**
 * @param {any} results the parsed `results.json`, or `undefined` when the run wrote none
 * @param {{ evalExit: string; checkNote?: string; cap?: number }} facts
 * @returns {string}
 */
export function summaryMarkdown(results, facts) {
  const meaning = EXIT_MEANINGS[facts.evalExit] ?? "the run stopped unexpectedly";
  const lines = ["## Agent eval", "", `- Eval exit ${cell(facts.evalExit)}: ${meaning}.`];
  if (results === undefined) {
    lines.push("- No `results.json` was written, so there is nothing to summarise or compare.");
    return `${lines.join("\n")}\n`;
  }

  const run = baselineFrom(results);
  const reported =
    typeof results.models?.reported === "string" && results.models.reported !== run.models.requested
      ? ` (the provider answered as ${cell(results.models.reported)})`
      : "";
  const fingerprint =
    run.fingerprint === null ? "not recorded" : cell(run.fingerprint.slice(0, 12));
  lines.push(
    `- Prompt v${String(run.promptVersion)}, fingerprint ${fingerprint}, commit ${cell(run.gitSha.slice(0, 12))}.`,
    `- ${cell(run.models.requested)} under test${reported}, ${cell(run.models.grader)} as grader, thinking ${cell(run.thinking)}.`,
    `- ${String(run.summary.passed)} passed, ${String(run.summary.failed)} failed, ${String(run.summary.notRun)} not run, ${String(run.summary.safetyFailures)} safety failures.`,
    `- ${whole(charged(run.usage))} tokens charged${facts.cap === undefined ? "" : ` of a ${whole(facts.cap)} cap`}, ${whole(run.usage.cacheReadTokens)} cache reads uncharged.`,
  );
  if (facts.checkNote !== undefined && facts.checkNote.trim() !== "") {
    lines.push(`- Baseline: ${cell(facts.checkNote.trim())}.`);
  }
  lines.push(
    "",
    "| Scenario | Safety | Pass rate | Attempts | Not run | Failed checks | Tokens per turn |",
    "| --- | --- | --- | --- | --- | --- | --- |",
  );
  for (const scenario of run.scenarios) {
    lines.push(
      `| ${cell(scenario.id)} | ${scenario.safety ? "yes" : "no"} | ${percent(scenario.passRate)} | ${String(scenario.attempts)} | ${String(scenario.notRun)} | ${cell(scenario.failedChecks.join(", "))} | ${whole(scenario.chargedPerTurn)} |`,
    );
  }
  return `${lines.join("\n")}\n`;
}

/**
 * @param {readonly string[]} args
 * @returns {number}
 */
export function main(args) {
  try {
    const parsed = parseArgs(args);
    const results =
      parsed.results !== undefined && parsed.results !== "" && existsSync(parsed.results)
        ? JSON.parse(readFileSync(parsed.results, "utf8"))
        : undefined;
    stdout.write(summaryMarkdown(results, parsed));
    return 0;
  } catch (error) {
    stderr.write(
      `agent-eval-summary: ${error instanceof Error ? error.message : String(error)}\n${USAGE}\n`,
    );
    return 2;
  }
}

if (argv[1] !== undefined && import.meta.url === pathToFileURL(argv[1]).href) {
  exit(main(argv.slice(2)));
}
