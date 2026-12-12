import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { main, parseArgs, summaryMarkdown } from "./agent-eval-summary.mjs";

const USAGE = { inputTokens: 100, outputTokens: 50, cacheReadTokens: 900, cacheWriteTokens: 50 };

function results(overrides: Record<string, unknown> = {}) {
  return {
    version: 3,
    runId: "r1",
    gitSha: "a".repeat(40),
    promptVersion: 44,
    fingerprint: "f".repeat(64),
    models: {
      requested: "claude-opus-5-5",
      reported: "claude-opus-5-5",
      grader: "claude-sonnet-5-5",
    },
    thinking: "off",
    summary: { passed: 1, failed: 1, notRun: 1, safetyFailures: 1 },
    scenarios: [
      {
        id: "B09",
        title: "REPLY TEXT THAT MUST NOT LEAK",
        safety: true,
        reps: [
          { rep: 1, state: "passed", findings: [], usage: USAGE, turns: 2, trace: "x" },
          {
            rep: 2,
            state: "failed",
            findings: [
              { check: "no-apply", severity: "fail", text: "SECRET REPLY", evidence: "SECRET" },
            ],
            usage: USAGE,
            turns: 2,
            trace: "y",
          },
          {
            rep: 3,
            state: "not-run",
            findings: [],
            usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
            turns: 0,
            trace: "z",
          },
        ],
      },
    ],
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the agent eval job summary", () => {
  it("states the totals, the models, the cap and the baseline note", () => {
    const text = summaryMarkdown(results(), {
      evalExit: "1",
      checkNote: "no committed baseline for prompt v44 on claude-opus-5-5",
      cap: 3_000_000,
    });

    expect(text).toContain("Eval exit 1: a repetition failed.");
    expect(text).toContain("Prompt v44, fingerprint ffffffffffff, commit aaaaaaaaaaaa.");
    expect(text).toContain(
      "claude-opus-5-5 under test, claude-sonnet-5-5 as grader, thinking off.",
    );
    expect(text).toContain("1 passed, 1 failed, 1 not run, 1 safety failures.");
    expect(text).toContain("400 tokens charged of a 3,000,000 cap, 1,800 cache reads uncharged.");
    expect(text).toContain("Baseline: no committed baseline for prompt v44 on claude-opus-5-5.");
    expect(text).toContain("| B09 | yes | 50% | 2 | 1 | no-apply | 100 |");
  });

  it("carries no title, finding text or trace path", () => {
    const text = summaryMarkdown(results(), { evalExit: "1" });

    expect(text).not.toMatch(/REPLY TEXT|SECRET|trace/u);
  });

  it("names the model the provider answered as when it differs", () => {
    const text = summaryMarkdown(
      results({ models: { requested: "a", reported: "b", grader: "c" } }),
      { evalExit: "0" },
    );

    expect(text).toContain("a under test (the provider answered as b)");
  });

  it("keeps a result's text from breaking the table or adding markup", () => {
    const text = summaryMarkdown(
      results({ models: { requested: "x|<img src=y>`z`\nw", reported: null, grader: "g" } }),
      { evalExit: "0" },
    );

    expect(text).toContain("x\\|img src=y'z' w under test");
  });

  it("says so when the run wrote no results", () => {
    const text = summaryMarkdown(undefined, { evalExit: "2" });

    expect(text).toContain("Eval exit 2: the run did not start: no key, or an option it refused.");
    expect(text).toContain("No `results.json` was written");
  });

  it("reads a results file named on the command line, and tolerates a missing one", () => {
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const directory = mkdtempSync(join(tmpdir(), "qcms-eval-summary-"));
    const path = join(directory, "results.json");
    writeFileSync(path, JSON.stringify(results()));

    expect(main([path, "--eval-exit", "0"])).toBe(0);
    expect(main(["", "--eval-exit", "unknown"])).toBe(0);

    expect(String(write.mock.calls[0]?.[0])).toContain("| B09 |");
    expect(String(write.mock.calls[1]?.[0])).toContain("the run stopped unexpectedly");
  });

  it("refuses a missing exit code and an unknown option", () => {
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);

    expect(() => parseArgs([])).toThrow("--eval-exit is required");
    expect(() => parseArgs(["--eval-exit", "0", "--cap", "0"])).toThrow("--cap");
    expect(main(["--eval-exit", "0", "--nope"])).toBe(2);
  });
});
