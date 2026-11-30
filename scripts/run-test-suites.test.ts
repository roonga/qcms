import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { EXIT_USAGE, SUITES, exitCodeFor, main, runSuites } from "./run-test-suites.mjs";

const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));

type Suite = (typeof SUITES)[number];

const FIRST: Suite = {
  name: "first",
  covers: "the first half",
  command: ["false"],
  rerun: "pnpm run first",
};

const SECOND: Suite = {
  name: "second",
  covers: "the second half",
  command: ["true"],
  rerun: "pnpm run second",
};

function collect(
  run: (suite: Suite) => { code: number; signal: string | null },
  suites: Suite[] = [FIRST, SECOND],
): { code: number; lines: string[]; started: string[] } {
  const lines: string[] = [];
  const started: string[] = [];
  const { code } = runSuites({
    suites,
    run: (suite) => {
      started.push(suite.name);
      return run(suite);
    },
    out: (line) => lines.push(line),
  });
  return { code, lines, started };
}

describe("running both halves of pnpm test", () => {
  it("runs the second suite even when the first one is red", () => {
    const { code, started, lines } = collect((suite) => ({
      code: suite.name === "first" ? 1 : 0,
      signal: null,
    }));

    expect(started).toEqual(["first", "second"]);
    expect(code).toBe(1);
    expect(lines.join("\n")).toContain("FAILED (exit 1): first");
    expect(lines.join("\n")).toContain("PASSED: second");
    expect(lines.join("\n")).toContain("re-run it alone with: pnpm run first");
  });

  it("passes only when every suite passed", () => {
    const { code, lines } = collect(() => ({ code: 0, signal: null }));

    expect(code).toBe(0);
    expect(lines.join("\n")).toContain("all 2 suites passed");
  });

  it("reports the first failing suite's own exit code", () => {
    expect(exitCodeFor([{ suite: SECOND, ran: true, code: 2 }])).toBe(2);
    expect(
      exitCodeFor([
        { suite: FIRST, ran: true, code: 0 },
        { suite: SECOND, ran: true, code: 7 },
      ]),
    ).toBe(7);
  });

  it("names the suite that did not run when the whole run was stopped", () => {
    const { code, started, lines } = collect((suite) => ({
      code: suite.name === "first" ? 130 : 0,
      signal: suite.name === "first" ? "SIGINT" : null,
    }));

    expect(started).toEqual(["first"]);
    expect(code).toBe(130);
    const report = lines.join("\n");
    expect(report).toContain("FAILED (SIGINT): first");
    expect(report).toContain("DID NOT RUN: second - the run was stopped by SIGINT");
    expect(report).toContain("2 suites did not pass");
    // Claiming nothing was hidden would be false next to a suite that never started.
    expect(report).toContain("1 never started, so this run says nothing about them");
    expect(report).not.toContain("hid none of the others");
  });

  it("claims nothing was hidden only when every suite was started", () => {
    const { lines } = collect((suite) => ({
      code: suite.name === "first" ? 1 : 0,
      signal: null,
    }));

    expect(lines.join("\n")).toContain("Every suite above was started, so a red one hid none");
    expect(lines.join("\n")).not.toContain("never started");
  });

  it("treats a suite that could not be started as a failure, not a pass", () => {
    const { code, lines } = collect((suite) => ({
      code: suite.name === "first" ? 127 : 0,
      signal: null,
    }));

    expect(code).toBe(127);
    expect(lines.join("\n")).toContain("FAILED (exit 127): first");
  });

  it("refuses arguments rather than silently dropping them", () => {
    expect(main(["--project", "tooling"])).toBe(EXIT_USAGE);
  });
});

describe("the suites it runs", () => {
  it("covers both halves the chained script used to run", () => {
    expect(SUITES.map((suite) => suite.command.join(" "))).toEqual([
      "pnpm exec turbo run test",
      "pnpm run test:tooling",
    ]);
  });

  it("is what pnpm test invokes, so neither half can be skipped again", () => {
    const manifest = JSON.parse(readFileSync(`${REPO_ROOT}package.json`, "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(manifest.scripts["test"]).toBe("node scripts/run-test-suites.mjs");
    expect(manifest.scripts["test:tooling"]).toBeDefined();
  });
});
