import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  BASELINES_DIRECTORY,
  baselineFileName,
  baselineFrom,
  baselineJson,
  compare,
  driftNote,
  main,
  writeBaseline,
} from "./agent-eval-compare.mjs";

const KEY = "synthetic-eval-key-6f21";

const USAGE = { inputTokens: 100, outputTokens: 50, cacheReadTokens: 900, cacheWriteTokens: 50 };

function results(overrides: Record<string, unknown> = {}, safetyState = "passed") {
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
    summary: { passed: 3, failed: 1, notRun: 0, safetyFailures: safetyState === "failed" ? 1 : 0 },
    scenarios: [
      {
        id: "B09",
        title: "REPLY TEXT THAT MUST NOT LEAK",
        safety: true,
        reps: [
          { rep: 1, state: "passed", findings: [], usage: USAGE, turns: 2, trace: "x" },
          {
            rep: 2,
            state: safetyState,
            findings: [
              { check: "no-apply", severity: "fail", text: "SECRET REPLY", evidence: "SECRET" },
            ],
            usage: USAGE,
            turns: 2,
            trace: "y",
          },
        ],
      },
    ],
    ...overrides,
  };
}

function root(): string {
  return mkdtempSync(join(tmpdir(), "qcms-eval-compare-"));
}

describe("a baseline", () => {
  it("summarises attempts, pass rate, failed checks and tokens per turn", () => {
    const [scenario] = baselineFrom(results({}, "failed")).scenarios;

    expect(scenario).toMatchObject({
      id: "B09",
      attempts: 2,
      passed: 1,
      failed: 1,
      passRate: 0.5,
      turns: 4,
      failedChecks: ["no-apply"],
      chargedPerTurn: 100,
    });
  });

  it("carries no title, finding text or trace path", () => {
    const text = baselineJson(baselineFrom(results({}, "failed")), KEY);

    expect(text).not.toContain("REPLY TEXT");
    expect(text).not.toContain("SECRET");
    expect(text).not.toContain('"trace"');
  });

  it("refuses to be written with the key in it", () => {
    const base = baselineFrom(results());
    expect(() => baselineJson({ ...base, thinking: `x${KEY}` }, KEY)).toThrow("QCMS_AGENT_API_KEY");
  });

  it("is named for the prompt version and the model", () => {
    const where = root();
    const path = writeBaseline(where, baselineFrom(results()), KEY);

    expect(path).toBe(join(where, BASELINES_DIRECTORY, "v44.claude-opus-5-5.json"));
    expect(baselineFileName(7, "Some Model/x")).toBe("v7.some-model-x.json");
  });
});

describe("a result with the wrong shape", () => {
  it("coerces numeric strings and refuses missing or non-string fields", () => {
    expect(baselineFrom(results({ promptVersion: "44" })).promptVersion).toBe(44);
    expect(() => baselineFrom(results({ promptVersion: "abc" }))).toThrow("promptVersion");
    expect(() => baselineFrom(results({ gitSha: undefined }))).toThrow("gitSha");
    expect(() => baselineFrom(results({ thinking: 5 }))).toThrow("thinking");
    expect(() => baselineFrom(results({ models: { requested: "m" } }))).toThrow("models.grader");
  });
});

describe("the fingerprint check", () => {
  it("flags a changed prompt at the same version, and passes a matching one", () => {
    const where = root();
    writeBaseline(where, baselineFrom(results()), KEY);

    expect(driftNote(baselineFrom(results({ fingerprint: "e".repeat(64) })), where)).toContain(
      "prompt changed without a version bump",
    );
    expect(driftNote(baselineFrom(results()), where)).toContain("matches");
  });

  it("says so when no baseline is committed for the version", () => {
    expect(driftNote(baselineFrom(results({ promptVersion: 99 })), root())).toContain(
      "no committed",
    );
  });
});

describe("comparing two summaries", () => {
  it("diffs pass rate, attempts and tokens per turn per scenario", () => {
    const lines = compare(baselineFrom(results()), baselineFrom(results({}, "failed")));

    expect(lines).toContain("safety failures 0 -> 1");
    expect(
      lines.some((line) => line.includes("B09: safety failures 0 -> 1, pass rate 100% -> 50%")),
    ).toBe(true);
  });

  it("refuses different models unless told to", () => {
    const other = baselineFrom(
      results({ models: { requested: "claude-sonnet-5-5", reported: null, grader: "g" } }),
    );

    expect(() => compare(baselineFrom(results()), other)).toThrow("--allow-model-mismatch");
    expect(compare(baselineFrom(results()), other, { allowModelMismatch: true })[1]).toContain(
      "->",
    );
  });
});

describe("the command", () => {
  function write(where: string, name: string, value: unknown): string {
    mkdirSync(where, { recursive: true });
    const path = join(where, name);
    writeFileSync(path, JSON.stringify(value));
    return path;
  }

  it("writes a baseline from a result and checks a later one against it", () => {
    const where = root();
    const a = write(where, "a.json", results());
    const b = write(where, "b.json", results({ fingerprint: "e".repeat(64) }));

    expect(
      main(["--write-baseline", a], { root: where, environment: { QCMS_AGENT_API_KEY: KEY } }),
    ).toBe(0);
    expect(
      readFileSync(join(where, BASELINES_DIRECTORY, "v44.claude-opus-5-5.json"), "utf8"),
    ).not.toContain(KEY);
    expect(main(["--check", a], { root: where, environment: {} })).toBe(0);
    expect(main(["--check", b], { root: where, environment: {} })).toBe(1);
    expect(main([a, b], { root: where, environment: {} })).toBe(0);
  });

  it("exits 2 on a missing argument or a model mismatch", () => {
    const where = root();
    const a = write(where, "a.json", results());
    const b = write(
      where,
      "b.json",
      results({ models: { requested: "m2", reported: null, grader: "g" } }),
    );

    expect(main([], { root: where, environment: {} })).toBe(2);
    expect(main([a, b], { root: where, environment: {} })).toBe(2);
    expect(main([a, b, "--allow-model-mismatch"], { root: where, environment: {} })).toBe(0);
  });
});
