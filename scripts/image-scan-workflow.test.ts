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

describe("the issue body stays renderable and postable", () => {
  it("truncates on whole lines rather than on a byte count", () => {
    expect(workflow).not.toContain("head -c");
    expect(workflow).toMatch(/awk -v limit="\$1"/);
  });

  it("bounds the whole body, not only the report it is built from", () => {
    const limits = [...workflow.matchAll(/clip (\d+) <+/g)].map((match) => Number(match[1]));
    expect(limits.length).toBeGreaterThanOrEqual(2);
    // The report bounded, the body bounded again, and the total below GitHub's 65,536.
    expect(Math.max(...limits)).toBeLessThan(65_536);
    expect(workflow).toMatch(/body=\$\(clip \d+ <<< "\$\{body\}"\)/);
  });

  it("feeds the whole-body bound without a pipe, which pipefail would fail the step on", () => {
    expect(workflow).not.toMatch(/\| clip \d+/);
  });

  it("appends the trusted marker after the bound, so truncation cannot drop it", () => {
    const bound = workflow.indexOf('clip 60000 <<< "${body}"');
    const marker = workflow.indexOf("image-scan-digest: %s");
    expect(bound).toBeGreaterThan(-1);
    expect(marker).toBeGreaterThan(bound);
  });
});

describe("the scanner pin", () => {
  it("is defined once, so two jobs cannot drift apart", () => {
    expect(workflow.match(/^ *GRYPE_VERSION:/gm)).toHaveLength(1);
    expect(workflow.match(/^ *GRYPE_SHA256:/gm)).toHaveLength(1);
  });
});
