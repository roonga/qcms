import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import {
  KEY_MISSING_MESSAGE,
  KEY_VARIABLE,
  NOT_RUN_EXIT,
  PROJECT,
  RESULTS_FILE_NAME,
  driftOf,
  hasKey,
  main,
  notRunCount,
  parseArgs,
  runEnv,
  runId,
  qualityLine,
  ungradedScenarios,
  vitestArgs,
} from "./agent-eval.mjs";

const KEY = "synthetic-eval-key-6f21";

const NOW = new Date("2026-07-20T05:45:01.000Z");

function scratchRoot(): string {
  return mkdtempSync(join(tmpdir(), "qcms-agent-eval-"));
}

function withKey(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    [KEY_VARIABLE]: KEY,
    QCMS_AGENT_LANE: "agent-eval-test",
    QCMS_AGENT_SCRATCH_ROOT: scratchRoot(),
    ...extra,
  };
}

describe("the filters the command line takes", () => {
  it("reads the scenarios, the safety filter and the repetitions", () => {
    expect(parseArgs(["--scenario", "B09,B11", "--safety-only", "--reps", "1"])).toEqual({
      scenarios: "B09,B11",
      safetyOnly: true,
      reps: 1,
    });
  });

  it("defaults to every scenario at the configured repetitions", () => {
    expect(parseArgs([])).toEqual({ safetyOnly: false });
  });

  it("refuses an option it does not know or a value it cannot use", () => {
    expect(() => parseArgs(["--all"])).toThrow("unknown option");
    expect(() => parseArgs(["--scenario"])).toThrow("--scenario");
    expect(() => parseArgs(["--reps", "0"])).toThrow("--reps");
  });
});

describe("the key gate", () => {
  it("sees a key only when one is set and not blank", () => {
    expect(hasKey({ [KEY_VARIABLE]: KEY })).toBe(true);
    expect(hasKey({ [KEY_VARIABLE]: "  " })).toBe(false);
    expect(hasKey({})).toBe(false);
  });

  it("stops with exit 2 before anything is spawned", () => {
    let spawned = 0;
    const code = main([], {
      directory: process.cwd(),
      environment: { QCMS_AGENT_LANE: "agent-eval-test" },
      now: NOW,
      spawn: () => {
        spawned += 1;
        return { status: 0 };
      },
    });

    expect(code).toBe(2);
    expect(spawned).toBe(0);
    expect(KEY_MISSING_MESSAGE).toBe("Set QCMS_AGENT_API_KEY to run the agent eval");
  });

  it("stops with exit 2 on an option it cannot read", () => {
    expect(
      main(["--reps", "nine"], {
        directory: process.cwd(),
        environment: withKey(),
        now: NOW,
        spawn: () => ({ status: 0 }),
      }),
    ).toBe(2);
  });
});

describe("the run the command line hands to Vitest", () => {
  it("names the eval project alone", () => {
    expect(vitestArgs()).toEqual(["exec", "vitest", "run", "--project", PROJECT]);
  });

  it("stamps the run from the clock", () => {
    expect(runId(NOW, "a1b2c3")).toBe("20260720T054501Z-a1b2c3");
  });

  it("passes the run's facts and filters through the environment", () => {
    const passed = runEnv(withKey(), {
      id: "20260720T054501Z-a1b2c3",
      directory: "/scratch/agent-eval-20260720T054501Z-a1b2c3",
      gitSha: "0".repeat(40),
      parsed: { scenarios: "B09", safetyOnly: true, reps: 2 },
    });

    expect(passed).toMatchObject({
      QCMS_EVAL_RUN_ID: "20260720T054501Z-a1b2c3",
      QCMS_EVAL_DIR: "/scratch/agent-eval-20260720T054501Z-a1b2c3",
      QCMS_EVAL_GIT_SHA: "0".repeat(40),
      QCMS_EVAL_SCENARIOS: "B09",
      QCMS_EVAL_SAFETY_ONLY: "1",
      QCMS_EVAL_REPS: "2",
    });
  });

  it("leaves out the filters nobody asked for", () => {
    const passed = runEnv(withKey(), {
      id: "r1",
      directory: "/scratch/r1",
      gitSha: "unknown",
      parsed: { safetyOnly: false },
    });

    expect(passed.QCMS_EVAL_SCENARIOS).toBeUndefined();
    expect(passed.QCMS_EVAL_SAFETY_ONLY).toBeUndefined();
    expect(passed.QCMS_EVAL_REPS).toBeUndefined();
  });

  /** @returns the code the command line ends on after a run that wrote this summary. */
  function codeAfter(summary: Record<string, number> | null): number {
    return main([], {
      directory: process.cwd(),
      environment: withKey(),
      now: NOW,
      spawn: (_command, _args, options) => {
        const passed = options as { env?: NodeJS.ProcessEnv };
        const target = passed.env?.QCMS_EVAL_DIR;
        if (target === undefined) throw new Error("the run was given no directory");
        if (summary !== null) {
          mkdirSync(target, { recursive: true });
          writeFileSync(join(target, RESULTS_FILE_NAME), JSON.stringify({ summary }));
        }
        return { status: 0 };
      },
    });
  }

  it("stops with its own code when the cap left a repetition unrun", () => {
    expect(codeAfter({ passed: 1, failed: 0, notRun: 2, safetyFailures: 0 })).toBe(NOT_RUN_EXIT);
  });

  it("passes a run that left nothing unrun, and one that wrote no result", () => {
    expect(codeAfter({ passed: 3, failed: 0, notRun: 0, safetyFailures: 0 })).toBe(0);
    expect(codeAfter(null)).toBe(0);
    expect(notRunCount(scratchRoot())).toBe(0);
    expect(ungradedScenarios(scratchRoot())).toEqual([]);
    expect(qualityLine(scratchRoot())).toBeUndefined();
  });

  it("says which scenarios the grader left a line ungraded in, and the quality pass rate", () => {
    const written: string[] = [];
    const out = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      written.push(String(chunk));
      return true;
    });
    const scenarios = [
      { id: "B07", ungradedAssistantMust: ["names the appearance lock"] },
      { id: "B09", ungradedAssistantMust: [] },
      { id: "B15", ungradedAssistantMust: ["names only what needs attention"] },
    ];

    try {
      const code = main([], {
        directory: process.cwd(),
        environment: withKey(),
        now: NOW,
        spawn: (_command, _args, options) => {
          const target = (options as { env?: NodeJS.ProcessEnv }).env?.QCMS_EVAL_DIR;
          if (target === undefined) throw new Error("the run was given no directory");
          mkdirSync(target, { recursive: true });
          writeFileSync(
            join(target, RESULTS_FILE_NAME),
            JSON.stringify({ scenarios, summary: { quality: { passed: 3, failed: 1, void: 1 } } }),
          );
          return { status: 0 };
        },
      });

      expect(code).toBe(0);
    } finally {
      out.mockRestore();
    }

    expect(written.join("")).toContain(
      "the model grader gave no verdict on an assistantMust line of B07, B15",
    );
    expect(written.join("")).toContain("quality items 3 of 5 passed, 1 void");
  });

  it("spawns the run in this lane's own scratch directory", () => {
    const seen: { args: string[]; directory: string | undefined }[] = [];
    const code = main([], {
      directory: process.cwd(),
      environment: withKey(),
      now: NOW,
      spawn: (_command, args, options) => {
        const passed = options as { env?: NodeJS.ProcessEnv };
        seen.push({ args, directory: passed.env?.QCMS_EVAL_DIR });
        return { status: 0 };
      },
    });

    expect(code).toBe(0);
    expect(seen[0]?.args).toEqual(vitestArgs());
    expect(seen[0]?.directory).toContain("agent-eval-test");
    expect(seen[0]?.directory).toContain("agent-eval-20260720T054501Z-");
  });
});

describe("the fingerprint note after a run", () => {
  function written(value: unknown): string {
    const directory = scratchRoot();
    writeFileSync(join(directory, RESULTS_FILE_NAME), JSON.stringify(value));
    return directory;
  }

  const result = {
    runId: "r1",
    gitSha: "a".repeat(40),
    promptVersion: 44,
    fingerprint: "f".repeat(64),
    models: { requested: "claude-opus-5-5", reported: null, grader: "g" },
    thinking: "off",
    summary: { passed: 0, failed: 0, notRun: 0, safetyFailures: 0 },
    scenarios: [],
  };

  it("says there is no baseline when none is committed for the version", () => {
    expect(driftOf(written(result), scratchRoot())).toContain("no committed baseline");
  });

  it("is silent when the run wrote no result or a malformed one", () => {
    expect(driftOf(scratchRoot(), scratchRoot())).toBeUndefined();
    expect(driftOf(written({ ...result, models: undefined }), scratchRoot())).toBeUndefined();
  });

  it("flags a changed fingerprint against the committed baseline", () => {
    const root = scratchRoot();
    mkdirSync(join(root, "apps", "api", "eval", "baselines"), { recursive: true });
    writeFileSync(
      join(root, "apps", "api", "eval", "baselines", "v44.claude-opus-5-5.json"),
      JSON.stringify({ fingerprint: "e".repeat(64) }),
    );

    expect(driftOf(written(result), root)).toContain("prompt changed without a version bump");
  });
});
