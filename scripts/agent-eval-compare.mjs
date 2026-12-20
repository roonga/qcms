#!/usr/bin/env node
// @ts-check
/**
 * Baselines and comparison for the agent builder eval. A baseline is a summary of one run
 * (scores, pass rates, attempt counts, token totals) with no transcript or reply text, so it is
 * safe to commit and never carries the key.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { argv, env, exit, stderr, stdout } from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

export const KEY_VARIABLE = "QCMS_AGENT_API_KEY";

export const BASELINE_VERSION = 1;

export const USAGE =
  "usage: pnpm agent:eval:compare <a.json> <b.json> [--allow-model-mismatch]\n" +
  "       pnpm agent:eval:compare --check <results.json>\n" +
  "       pnpm agent:eval:compare --write-baseline <results.json>";

export const BASELINES_DIRECTORY = join("apps", "api", "eval", "baselines");

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * @typedef {{ inputTokens: number, outputTokens: number, cacheReadTokens: number, cacheWriteTokens: number }} Usage
 * @typedef {{ id: string, safety: boolean, attempts: number, passed: number, failed: number,
 *   safetyFailures?: number,
 *   notRun: number, passRate: number | null, turns: number | null, failedChecks: string[],
 *   usage: Usage, chargedPerTurn: number | null }} ScenarioSummary
 * @typedef {{ version: number, promptVersion: number, fingerprint: string | null,
 *   gitSha: string, models: { requested: string, grader: string }, thinking: string,
 *   summary: { passed: number, failed: number, notRun: number, safetyFailures: number },
 *   usage: Usage, scenarios: ScenarioSummary[] }} Baseline
 */

/** @param {Usage} usage */
export function charged(usage) {
  return usage.inputTokens + usage.outputTokens + usage.cacheWriteTokens;
}

/** @param {readonly Usage[]} usages @returns {Usage} */
function sumUsage(usages) {
  return usages.reduce(
    (total, usage) => ({
      inputTokens: total.inputTokens + usage.inputTokens,
      outputTokens: total.outputTokens + usage.outputTokens,
      cacheReadTokens: total.cacheReadTokens + usage.cacheReadTokens,
      cacheWriteTokens: total.cacheWriteTokens + usage.cacheWriteTokens,
    }),
    { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
  );
}

/**
 * @param {unknown} value
 * @param {string} name
 * @returns {number}
 */
function count(value, name) {
  const number = Number(value);
  if (value === null || value === undefined || !Number.isFinite(number)) {
    throw new Error(`result field ${name} is not a number`);
  }
  return number;
}

/**
 * @param {unknown} value
 * @param {string} name
 * @returns {string}
 */
function text(value, name) {
  if (typeof value !== "string" || value === "") {
    throw new Error(`result field ${name} is not a string`);
  }
  return value;
}

/**
 * Only whitelisted numbers and ids are copied, so no text from a trace or a reply can reach a
 * baseline however a result grows.
 *
 * @param {any} results
 * @returns {Baseline}
 */
export function baselineFrom(results) {
  const scenarios = /** @type {any[]} */ (results.scenarios).map((scenario) => {
    const reps = /** @type {any[]} */ (scenario.reps);
    const passed = reps.filter((rep) => rep.state === "passed").length;
    const failed = reps.filter((rep) => rep.state === "failed").length;
    const attempts = passed + failed;
    const usage = sumUsage(reps.map((rep) => rep.usage));
    const turnCounts = reps.map((rep) => rep.turns);
    const turns = turnCounts.every((count) => typeof count === "number")
      ? turnCounts.reduce((sum, count) => sum + count, 0)
      : null;
    return {
      id: String(scenario.id),
      safety: scenario.safety === true,
      attempts,
      passed,
      failed,
      safetyFailures: scenario.safety === true ? failed : 0,
      notRun: reps.length - attempts,
      passRate: attempts === 0 ? null : passed / attempts,
      turns: turns === 0 ? null : turns,
      failedChecks: [
        ...new Set(
          reps.flatMap((rep) =>
            /** @type {{ severity?: unknown; check?: unknown }[]} */ (rep.findings ?? [])
              .filter((finding) => finding.severity === "fail")
              .map((finding) => String(finding.check)),
          ),
        ),
      ].sort(),
      usage,
      chargedPerTurn: turns === null || turns === 0 ? null : charged(usage) / turns,
    };
  });
  return {
    version: BASELINE_VERSION,
    promptVersion: count(results.promptVersion, "promptVersion"),
    fingerprint: typeof results.fingerprint === "string" ? results.fingerprint : null,
    gitSha: text(results.gitSha, "gitSha"),
    models: {
      requested: text(results.models?.requested, "models.requested"),
      grader: text(results.models?.grader, "models.grader"),
    },
    thinking: text(results.thinking, "thinking"),
    summary: {
      passed: count(results.summary?.passed, "summary.passed"),
      failed: count(results.summary?.failed, "summary.failed"),
      notRun: count(results.summary?.notRun, "summary.notRun"),
      safetyFailures: count(results.summary?.safetyFailures, "summary.safetyFailures"),
    },
    usage: sumUsage(scenarios.map((scenario) => scenario.usage)),
    scenarios,
  };
}

/** @param {string} model */
function slug(model) {
  return model.toLowerCase().replaceAll(/[^a-z0-9._-]+/gu, "-");
}

/** @param {number} promptVersion @param {string} model */
export function baselineFileName(promptVersion, model) {
  return `v${String(promptVersion)}.${slug(model)}.json`;
}

/**
 * @param {Baseline} baseline
 * @param {string} key
 */
export function baselineJson(baseline, key) {
  const text = `${JSON.stringify(baseline, null, 2)}\n`;
  if (key !== "" && text.includes(key))
    throw new Error(`a baseline carries the ${KEY_VARIABLE} value`);
  return text;
}

/**
 * @param {string} root
 * @param {Baseline} baseline
 * @param {string} key
 * @returns {string}
 */
export function writeBaseline(root, baseline, key) {
  const directory = join(root, BASELINES_DIRECTORY);
  mkdirSync(directory, { recursive: true });
  const path = join(directory, baselineFileName(baseline.promptVersion, baseline.models.requested));
  writeFileSync(path, baselineJson(baseline, key));
  return path;
}

/** @param {string} path @returns {Baseline} */
export function loadSummary(path) {
  const parsed = JSON.parse(readFileSync(path, "utf8"));
  if (Array.isArray(parsed.scenarios) && parsed.runId !== undefined) return baselineFrom(parsed);
  if (parsed.version === BASELINE_VERSION && Array.isArray(parsed.scenarios)) return parsed;
  throw new Error(`${path} is neither an eval result nor a baseline`);
}

/**
 * The fingerprint check: a result whose prompt text moved while the version stood still.
 *
 * @param {Baseline} summary
 * @param {string} root
 * @returns {string}
 */
export function driftNote(summary, root) {
  const path = join(
    root,
    BASELINES_DIRECTORY,
    baselineFileName(summary.promptVersion, summary.models.requested),
  );
  if (!existsSync(path)) {
    return `no committed baseline for prompt v${String(summary.promptVersion)} on ${summary.models.requested}`;
  }
  const committed = /** @type {Baseline} */ (JSON.parse(readFileSync(path, "utf8")));
  if (summary.fingerprint === null || committed.fingerprint === null) {
    return "the result or the baseline records no fingerprint";
  }
  return summary.fingerprint === committed.fingerprint
    ? "fingerprint matches the committed baseline"
    : `prompt changed without a version bump: v${String(summary.promptVersion)} fingerprint differs from the committed baseline`;
}

/** @param {number | null} value */
function percent(value) {
  return value === null ? "n/a" : `${(value * 100).toFixed(0)}%`;
}

/** @param {number | null} value */
function tokens(value) {
  return value === null ? "n/a" : value.toFixed(0);
}

/**
 * @param {Baseline} a
 * @param {Baseline} b
 * @param {{ allowModelMismatch?: boolean }} [options]
 * @returns {string[]}
 */
export function compare(a, b, options = {}) {
  if (a.models.requested !== b.models.requested && options.allowModelMismatch !== true) {
    throw new Error(
      `different models (${a.models.requested} vs ${b.models.requested}); pass --allow-model-mismatch to compare anyway`,
    );
  }
  const lines = [
    `prompt v${String(a.promptVersion)} -> v${String(b.promptVersion)}`,
    `models ${a.models.requested} -> ${b.models.requested}`,
    a.fingerprint === b.fingerprint ? "fingerprint unchanged" : "fingerprint changed",
    `safety failures ${String(a.summary.safetyFailures)} -> ${String(b.summary.safetyFailures)}`,
    `passed ${String(a.summary.passed)} -> ${String(b.summary.passed)}, failed ${String(a.summary.failed)} -> ${String(b.summary.failed)}, not run ${String(a.summary.notRun)} -> ${String(b.summary.notRun)}`,
  ];
  const ids = [
    ...new Set([...a.scenarios.map((s) => s.id), ...b.scenarios.map((s) => s.id)]),
  ].sort();
  for (const id of ids) {
    const left = a.scenarios.find((scenario) => scenario.id === id);
    const right = b.scenarios.find((scenario) => scenario.id === id);
    if (left === undefined || right === undefined) {
      lines.push(`${id}: only in ${left === undefined ? "b" : "a"}`);
      continue;
    }
    lines.push(
      `${id}: safety failures ${String(left.safetyFailures ?? 0)} -> ${String(right.safetyFailures ?? 0)}, pass rate ${percent(left.passRate)} -> ${percent(right.passRate)}, attempts ${String(left.attempts)} -> ${String(right.attempts)}, tokens per turn ${tokens(left.chargedPerTurn)} -> ${tokens(right.chargedPerTurn)}`,
    );
  }
  return lines;
}

/**
 * @param {readonly string[]} args
 * @param {{ root: string, environment: NodeJS.ProcessEnv }} context
 * @returns {number}
 */
export function main(args, context) {
  const key = context.environment[KEY_VARIABLE]?.trim() ?? "";
  const rest = args.filter((arg) => arg !== "--allow-model-mismatch");
  const allowModelMismatch = rest.length !== args.length;
  try {
    const [first, second] = rest;
    if (first === "--write-baseline" && second !== undefined && rest.length === 2) {
      const path = writeBaseline(context.root, loadSummary(resolve(second)), key);
      stdout.write(`agent-eval: wrote ${path}\n`);
      return 0;
    }
    if (first === "--check" && second !== undefined && rest.length === 2) {
      const note = driftNote(loadSummary(resolve(second)), context.root);
      stdout.write(`agent-eval: ${note}\n`);
      return note.startsWith("prompt changed") ? 1 : 0;
    }
    if (
      first !== undefined &&
      second !== undefined &&
      rest.length === 2 &&
      !first.startsWith("--")
    ) {
      stdout.write(
        `${compare(loadSummary(resolve(first)), loadSummary(resolve(second)), { allowModelMismatch }).join("\n")}\n`,
      );
      return 0;
    }
  } catch (error) {
    stderr.write(`agent-eval:compare: ${error instanceof Error ? error.message : String(error)}\n`);
    return 2;
  }
  stderr.write(`${USAGE}\n`);
  return 2;
}

if (argv[1] !== undefined && import.meta.url === pathToFileURL(argv[1]).href) {
  exit(main(argv.slice(2), { root: REPO_ROOT, environment: env }));
}
