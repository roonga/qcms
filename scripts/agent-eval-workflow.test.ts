import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const workflow = readFileSync(
  fileURLToPath(new URL("../.github/workflows/agent-eval.yml", import.meta.url)),
  "utf8",
);

function step(name: string): string {
  const start = workflow.indexOf(`- name: ${name}`);
  expect(start).toBeGreaterThan(-1);
  const next = workflow.indexOf("\n      - ", start + 1);
  return next === -1 ? workflow.slice(start) : workflow.slice(start, next);
}

describe("agent eval workflow", () => {
  it("runs by hand only, so no pull request code ever runs with the key", () => {
    expect(workflow).toMatch(/^on:\n {2}workflow_dispatch:\n/m);
    expect(workflow).not.toMatch(/pull_request|schedule:|push:|workflow_run|merge_group/u);
  });

  it("holds a read-only token, one run at a time and the plan's time limit", () => {
    expect(workflow).toMatch(/^permissions:\n {2}contents: read\n\n/m);
    expect(workflow).toMatch(
      /^concurrency:\n {2}group: agent-eval\n {2}cancel-in-progress: false\n/m,
    );
    expect(workflow).toMatch(/^ {4}timeout-minutes: 45$/m);
    expect(workflow).toMatch(/^ {4}environment: agent-eval$/m);
  });

  it("hands the key to the eval step alone", () => {
    const uses = workflow.match(/secrets\.QCMS_AGENT_API_KEY/gu) ?? [];
    expect(uses).toHaveLength(2);
    expect(step("Check the key and the inputs")).toContain(
      "HAS_KEY: ${{ secrets.QCMS_AGENT_API_KEY != '' }}",
    );
    expect(step("Run the eval")).toContain("QCMS_AGENT_API_KEY: ${{ secrets.QCMS_AGENT_API_KEY }}");
  });

  it("stops with exit 2 before installing anything when the key is unset", () => {
    const check = step("Check the key and the inputs");
    expect(check).toContain(
      'echo "::error::Set QCMS_AGENT_API_KEY to run the agent eval"\n            exit 2',
    );
    expect(workflow.indexOf("Check the key and the inputs")).toBeLessThan(
      workflow.indexOf("pnpm install"),
    );
  });

  it("fixes the token cap at the E4 value rather than taking it as an input", () => {
    expect(workflow).toContain('QCMS_EVAL_MAX_TOKENS: "3000000"');
    expect(workflow).not.toMatch(/inputs\.[a-z-]*(cap|tokens)/u);
  });

  it("never expands an input inside a script", () => {
    expect(workflow).toMatch(/inputs\.scenarios/u);
    for (const match of workflow.matchAll(/\$\{\{\s*inputs\.[a-z-]+\s*\}\}/gu)) {
      const lineStart = workflow.lastIndexOf("\n", match.index) + 1;
      expect(workflow.slice(lineStart, match.index)).toMatch(/^\s+[A-Z_]+: $/u);
    }
  });

  it("checks against the committed baseline, then summarises and uploads even after a failure or the timeout", () => {
    expect(step("Check the run against the committed baseline")).toContain(
      'pnpm --silent agent:eval:compare --check "${results}"',
    );
    expect(step("Check the run against the committed baseline")).toContain(
      "if: ${{ !cancelled() && steps.eval.outcome != 'skipped' }}",
    );
    for (const name of ["Write the job summary", "Upload the results and traces"]) {
      expect(step(name)).toContain("if: ${{ always() && steps.eval.outcome != 'skipped' }}");
    }
    expect(step("Write the job summary")).toContain('>> "${GITHUB_STEP_SUMMARY}"');
    expect(step("Upload the results and traces")).toContain("uses: actions/upload-artifact@v7");
  });
});
