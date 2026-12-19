import { describe, expect, it } from "vitest";

import {
  EXIT_FAILED,
  EXIT_NEVER_CREATED,
  EXIT_PASSED,
  EXIT_STILL_RUNNING,
  REQUIRED_CONTEXTS,
  contextStates,
  describeState,
  parseArgs,
  verdict,
} from "./ci-wait.mjs";

type Run = Parameters<typeof contextStates>[0][number];

function run(id: number, name: string, status: string, conclusion: string | null = null): Run {
  return { id, name, status, conclusion, html_url: `https://example.test/runs/${String(id)}` };
}

const ALL_GREEN: Run[] = REQUIRED_CONTEXTS.map((name, index) =>
  run(10 + index, name, "completed", "success"),
);

describe("contextStates", () => {
  it("takes the newest run when a context ran twice", () => {
    const states = contextStates([
      ...ALL_GREEN,
      run(5, "browser-e2e", "completed", "failure"),
      run(99, "verify", "in_progress"),
    ]);

    expect(states.find((state) => state.context === "browser-e2e")?.state).toBe("passed");
    expect(states.find((state) => state.context === "verify")?.state).toBe("pending");
  });

  it("reads a mixed set, ignoring contexts the ruleset does not require", () => {
    const states = contextStates([
      run(1, "verify", "completed", "success"),
      run(2, "api-e2e", "completed", "failure"),
      run(3, "browser-e2e", "queued"),
      run(4, "full-stack-e2e", "completed", "skipped"),
      run(5, "browser-e2e (shard 1/5)", "completed", "failure"),
    ]);

    expect(states.map((state) => state.state)).toEqual(["passed", "failed", "pending", "passed"]);
    expect(describeState(states[1] ?? { context: "", state: "missing" })).toBe(
      "api-e2e: failure https://example.test/runs/2",
    );
  });

  it("reports a context with no run as missing, not pending or failed", () => {
    const states = contextStates(ALL_GREEN.filter((entry) => entry.name !== "full-stack-e2e"));

    expect(states.at(-1)).toEqual({ context: "full-stack-e2e", state: "missing" });
    expect(describeState(states.at(-1) ?? { context: "", state: "pending" })).toContain(
      "no run on this commit yet",
    );
  });

  it("names the ruleset's four contexts", () => {
    expect(REQUIRED_CONTEXTS).toEqual(["verify", "api-e2e", "browser-e2e", "full-stack-e2e"]);
  });
});

describe("verdict", () => {
  const states = (runs: Run[]) => contextStates(runs);

  it("passes when every context passed", () => {
    expect(verdict(states(ALL_GREEN), false)).toBe(EXIT_PASSED);
  });

  it("fails as soon as one context failed, without waiting for the slice", () => {
    const runs = [...ALL_GREEN.slice(1), run(1, "verify", "completed", "failure")];
    runs.push(run(50, "api-e2e", "in_progress"));
    expect(verdict(states(runs), false, true)).toBe(EXIT_FAILED);
  });

  it("treats a cancelled newest run as pending while another run is in flight", () => {
    const runs = [...ALL_GREEN.slice(1), run(1, "verify", "completed", "cancelled")];
    runs.push(run(50, "api-e2e", "in_progress"));
    expect(verdict(states(runs), false, true)).toBeUndefined();
    expect(verdict(states(runs), true, true)).toBe(EXIT_STILL_RUNNING);
  });

  it("fails on a cancelled newest run once nothing is in flight", () => {
    const runs = [...ALL_GREEN.slice(1), run(1, "verify", "completed", "cancelled")];
    expect(verdict(states(runs), false, false)).toBe(EXIT_FAILED);
  });

  it("keeps waiting inside the slice and exits 75 at its end while anything runs", () => {
    const runs = [...ALL_GREEN, run(50, "api-e2e", "in_progress")];
    expect(verdict(states(runs), false)).toBeUndefined();
    expect(verdict(states(runs), true)).toBe(EXIT_STILL_RUNNING);
  });

  it("exits with its own code when a context never started and nothing else runs", () => {
    const runs = ALL_GREEN.filter((entry) => entry.name !== "api-e2e");
    expect(verdict(states(runs), false)).toBeUndefined();
    expect(verdict(states(runs), true)).toBe(EXIT_NEVER_CREATED);
  });

  it("keeps waiting for an aggregate context while its shards still run", () => {
    const runs = ALL_GREEN.filter((entry) => entry.name !== "browser-e2e");
    expect(verdict(states(runs), true, true)).toBe(EXIT_STILL_RUNNING);
  });
});

describe("parseArgs", () => {
  it("takes a commit and optional slice and poll lengths", () => {
    expect(parseArgs(["abc123", "--slice", "60", "--poll", "5"])).toEqual({
      ok: true,
      ref: "abc123",
      sliceSeconds: 60,
      pollSeconds: 5,
    });
  });

  it("refuses a missing commit, a second commit and a bad number", () => {
    expect(parseArgs([]).ok).toBe(false);
    expect(parseArgs(["a", "b"]).ok).toBe(false);
    expect(parseArgs(["a", "--slice", "0"]).ok).toBe(false);
    expect(parseArgs(["a", "--wat"]).ok).toBe(false);
  });
});
