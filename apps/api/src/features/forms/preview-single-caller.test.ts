import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

/**
 * The admin draft preview is the one tolerant compile (ADR-02's Note): the only caller that sets
 * `allowUnpublishedPins`, and the only one that takes question versions from a request body.
 * Walked over the source, so a second caller fails here before any review has to notice it.
 */

const SRC = fileURLToPath(new URL("../..", import.meta.url));

function sources(dir: string): readonly string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return name.endsWith(".ts") && !name.endsWith(".test.ts") ? [path] : [];
  });
}

function filesUsing(pattern: RegExp): readonly string[] {
  return sources(SRC)
    .filter((path) => pattern.test(readFileSync(path, "utf8")))
    .map((path) => relative(SRC, path).replaceAll("\\", "/"))
    .sort();
}

function handlerOf(source: string, needle: string): string | undefined {
  const at = source.indexOf(needle);
  if (at < 0) return undefined;
  const start = source.lastIndexOf("export function ", at);
  const name = /export function (\w+)/u.exec(source.slice(start));
  return name?.[1];
}

describe("the tolerant draft compile", () => {
  const handler = readFileSync(join(SRC, "features/forms/handler.ts"), "utf8");

  it("is set by the admin draft preview alone", () => {
    expect(filesUsing(/^ +allowUnpublishedPins: true,$/mu)).toEqual(["features/forms/handler.ts"]);
    expect(handler.match(/^ +allowUnpublishedPins: true,$/gmu)).toHaveLength(1);
    expect(handlerOf(handler, "      allowUnpublishedPins: true,")).toBe("makePreviewDraftHandler");
  });

  it("takes question versions from a request body in the admin draft preview alone", () => {
    expect(filesUsing(/previewPending\(/u)).toEqual(["features/forms/handler.ts"]);
    expect(handler.match(/await previewPending\(/gu)).toHaveLength(1);
    expect(handlerOf(handler, "await previewPending(")).toBe("makePreviewDraftHandler");
    expect(filesUsing(/requireHeldProposal\(/u)).toEqual([
      "features/agent/handler.ts",
      "features/agent/held-proposal.ts",
      "features/forms/handler.ts",
    ]);
  });
});
