import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const workflow = readFileSync(
  fileURLToPath(new URL("../.github/workflows/images.yml", import.meta.url)),
  "utf8",
);

describe("the marker the weekly silence turns on", () => {
  it("reads it only from this job's own author, in the body and in the comments", () => {
    const bound = workflow.match(
      /--jq '(?:\.\[\] \| )?select\(\.user\.login == "github-actions\[bot\]"\) \| \.body'/g,
    );
    expect(bound).toHaveLength(2);
  });

  it("reads it from no unfiltered body, which a third party could forge", () => {
    expect(workflow).not.toContain("--jq .body");
    expect(workflow).not.toContain("--jq '.[].body'");
  });
});

describe("the issue body stays renderable", () => {
  it("truncates on whole lines rather than on a byte count", () => {
    expect(workflow).not.toContain("head -c");
    expect(workflow).toMatch(/awk -v limit=50000/);
  });
});

describe("the trixie trigger is observed", () => {
  it("runs its own job, so the scan job keeps contacting no registry", () => {
    expect(workflow).toMatch(/^ {2}base-watch:$/m);
    expect(workflow).toContain("needs: [scan, base-watch]");
    const scanJob = workflow.slice(
      workflow.indexOf("\n  scan:\n"),
      workflow.indexOf("\n  base-watch:\n"),
    );
    expect(scanJob).not.toContain("image-base-watch.mjs");
  });

  it("folds its verdict into the marker, so a trixie-only change still reports", () => {
    expect(workflow).toContain("jq -er '.digest' \"${watch}/summary.json\"");
    expect(workflow).toContain("sha256sum");
  });
});
