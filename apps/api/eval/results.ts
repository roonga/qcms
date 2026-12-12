import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  MAX_TEXT,
  STATUS_FILE_NAME,
  createStatus,
  withScenario,
  writeStatus,
} from "../../../scripts/agent-review/eval-status.mjs";
import type { Budget, Usage } from "./budget.js";
import { capReached, sumUsage } from "./budget.js";
import { keyFreeJson } from "./key.js";
import type { EvalFinding } from "./findings.js";
import {
  qualityScore,
  ungradedLines,
  type QualityGrade,
  type QualityScore,
} from "./model-grader.js";
import type { EvalScenario } from "./scenarios.js";
import type { ScenarioTrace, TraceModels } from "./trace.js";

export const RESULTS_VERSION = 3;

export const RESULTS_FILE_NAME = "results.json";

export type RepState = "passed" | "failed" | "not-run";

export interface RepResult {
  readonly rep: number;
  readonly state: RepState;
  readonly findings: readonly EvalFinding[];
  readonly usage: Usage;
  /** Absent on a repetition that threw before a trace existed. */
  readonly turns?: number;
  readonly trace: string | null;
  /** The model grader's verdicts on the scenario's `assistantMust` lines. */
  readonly quality: readonly QualityGrade[];
  readonly graderUsage: Usage;
}

export interface ScenarioResult {
  readonly id: string;
  readonly title: string;
  readonly safety: boolean;
  /** The `assistantMust` lines no repetition earned a pass or a fail on. */
  readonly ungradedAssistantMust: readonly string[];
  readonly reps: readonly RepResult[];
}

export interface ScoredScenario extends ScenarioResult {
  readonly quality: QualityScore;
}

export interface RunSummary {
  readonly passed: number;
  readonly failed: number;
  readonly notRun: number;
  readonly safetyFailures: number;
  readonly quality: QualityScore;
}

export interface EvalResults {
  readonly version: number;
  readonly runId: string;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly gitSha: string;
  readonly promptVersion: number;
  readonly fingerprint: string;
  readonly models: TraceModels;
  readonly thinking: string;
  readonly cap: { readonly maxTokens: number; readonly spent: Usage; readonly reached: boolean };
  readonly scenarios: readonly ScoredScenario[];
  readonly summary: RunSummary;
}

export function emptyResults(scenarios: readonly EvalScenario[]): ScenarioResult[] {
  return scenarios.map((scenario) => ({
    id: scenario.id,
    title: scenario.title,
    safety: scenario.safety,
    ungradedAssistantMust: scenario.assistantMust,
    reps: [],
  }));
}

/** The scenarios with a line the model grader gave no verdict on, in run order. */
export function ungradedScenarios(scenarios: readonly ScenarioResult[]): string[] {
  return scenarios
    .filter((scenario) => scenario.ungradedAssistantMust.length > 0)
    .map((scenario) => scenario.id);
}

export function withRep(
  scenarios: readonly ScenarioResult[],
  id: string,
  rep: RepResult,
): ScenarioResult[] {
  const found = scenarios.some((scenario) => scenario.id === id);
  if (!found) throw new Error(`no scenario '${id}' in this run`);
  return scenarios.map((scenario) =>
    scenario.id === id ? { ...scenario, reps: [...scenario.reps, rep] } : scenario,
  );
}

/** A repetition the cap stopped is reported as not run, never as a pass. */
export function notRun(rep: number): RepResult {
  return {
    rep,
    state: "not-run",
    findings: [],
    usage: sumUsage([]),
    trace: null,
    quality: [],
    graderUsage: sumUsage([]),
  };
}

/** A scenario the cap stopped part way through is not run, whatever its turns managed. */
export function repState(complete: boolean, failureCount: number): RepState {
  if (!complete) return "not-run";
  return failureCount === 0 ? "passed" : "failed";
}

function gradesOf(scenarios: readonly ScenarioResult[]): QualityGrade[] {
  return scenarios.flatMap((scenario) => scenario.reps.flatMap((rep) => rep.quality));
}

/** Each scenario's quality pass rate, and the lines that earned no verdict in any repetition. */
export function scoreScenarios(scenarios: readonly ScenarioResult[]): ScoredScenario[] {
  return scenarios.map((scenario) => {
    const grades = gradesOf([scenario]);
    return {
      ...scenario,
      ungradedAssistantMust: ungradedLines(scenario.ungradedAssistantMust, grades),
      quality: qualityScore(grades),
    };
  });
}

export function summarise(scenarios: readonly ScenarioResult[]): RunSummary {
  const reps = scenarios.flatMap((scenario) =>
    scenario.reps.map((rep) => ({ safety: scenario.safety, state: rep.state })),
  );
  return {
    passed: reps.filter((rep) => rep.state === "passed").length,
    failed: reps.filter((rep) => rep.state === "failed").length,
    notRun: reps.filter((rep) => rep.state === "not-run").length,
    safetyFailures: reps.filter((rep) => rep.safety && rep.state === "failed").length,
    quality: qualityScore(gradesOf(scenarios)),
  };
}

export function usageOfResults(scenarios: readonly ScenarioResult[]): Usage {
  return sumUsage(scenarios.flatMap((scenario) => scenario.reps.map((rep) => rep.usage)));
}

export function graderUsageOfResults(scenarios: readonly ScenarioResult[]): Usage {
  return sumUsage(scenarios.flatMap((scenario) => scenario.reps.map((rep) => rep.graderUsage)));
}

export interface RunFacts {
  readonly runId: string;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly gitSha: string;
  readonly promptVersion: number;
  readonly fingerprint: string;
  readonly models: TraceModels;
  readonly thinking: string;
  readonly budget: Budget;
}

export function buildResults(facts: RunFacts, scenarios: readonly ScenarioResult[]): EvalResults {
  return {
    version: RESULTS_VERSION,
    runId: facts.runId,
    startedAt: facts.startedAt,
    finishedAt: facts.finishedAt,
    gitSha: facts.gitSha,
    promptVersion: facts.promptVersion,
    fingerprint: facts.fingerprint,
    models: facts.models,
    thinking: facts.thinking,
    cap: {
      maxTokens: facts.budget.maxTokens,
      spent: facts.budget.spent,
      reached: capReached(facts.budget),
    },
    scenarios: scoreScenarios(scenarios),
    summary: summarise(scenarios),
  };
}

export function traceFileName(trace: ScenarioTrace): string {
  return `trace-${trace.scenarioId}-${String(trace.rep)}.json`;
}

export function writeTrace(directory: string, trace: ScenarioTrace, key: string): string {
  mkdirSync(directory, { recursive: true });
  const path = join(directory, traceFileName(trace));
  writeFileSync(path, keyFreeJson(path, trace, key));
  return path;
}

export function writeResults(directory: string, results: EvalResults, key: string): string {
  mkdirSync(directory, { recursive: true });
  const path = join(directory, RESULTS_FILE_NAME);
  writeFileSync(path, keyFreeJson(path, results, key));
  return path;
}

export interface StatusFile {
  readonly path: string;
  set(id: string, patch: Record<string, unknown>, now: string): void;
}

/** The status file holds one short line with no address in it; a thrown message is neither. */
export function statusNote(text: string): string {
  const flat = text.replaceAll(/\s+/gu, " ").replaceAll("://", " ").trim();
  return flat.length <= MAX_TEXT ? flat : `${flat.slice(0, MAX_TEXT - 3)}...`;
}

/**
 * The live status a monitor outside the run reads, every write of it read for the key first.
 * `adminUrl` names where the turns run: this layer drives the API in process, so there is no
 * admin to point at.
 */
export function openStatus(
  directory: string,
  run: { runId: string; startedAt: string; promptVersion: number; gitSha: string },
  scenarios: readonly EvalScenario[],
  key: string,
): StatusFile {
  mkdirSync(directory, { recursive: true });
  const path = join(directory, STATUS_FILE_NAME);
  const write = (value: Record<string, unknown>): string =>
    writeStatus(path, value, (serialising) => keyFreeJson(path, serialising, key));
  let status = createStatus({
    runId: run.runId,
    startedAt: run.startedAt,
    stack: {
      adminUrl: "in-process",
      promptVersion: String(run.promptVersion),
      headSha: run.gitSha,
    },
    scenarios: scenarios.map((scenario) => ({
      id: scenario.id,
      title: scenario.title,
      budget: scenario.messages.length,
    })),
  });
  write(status);
  return {
    path,
    set(id, patch, now) {
      status = withScenario(status, id, patch, now);
      write(status);
    },
  };
}
