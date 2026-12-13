import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, describe, expect, it } from "vitest";

import { nodeEngineRefusal, satisfiesEngine } from "./node-engine.mjs";

const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));
const SCRIPT = fileURLToPath(new URL("node-engine.mjs", import.meta.url));

const temporaryDirectories: string[] = [];

afterAll(() => {
  for (const directory of temporaryDirectories) rmSync(directory, { recursive: true, force: true });
});

function manifestWith(engines: unknown): string {
  const directory = mkdtempSync(join(tmpdir(), "qcms-node-engine-"));
  temporaryDirectories.push(directory);
  const path = join(directory, "package.json");
  writeFileSync(path, JSON.stringify({ name: "x", engines }), "utf8");
  return path;
}

describe("satisfiesEngine", () => {
  it("reads the floor forms an engines field here uses", () => {
    expect(satisfiesEngine("v26.0.0", ">=26")).toBe(true);
    expect(satisfiesEngine("v26.15.0", ">=26")).toBe(true);
    expect(satisfiesEngine("v24.21.0", ">=26")).toBe(false);
    expect(satisfiesEngine("v24.14.0", ">=24.15.0")).toBe(false);
    expect(satisfiesEngine("v27.0.0-nightly20270101", ">=26")).toBe(true);
    expect(satisfiesEngine("v26.0.0", ">26")).toBe(false);
  });

  it("takes alternatives and caret ranges", () => {
    const range = "^22.22.2 || ^24.15.0 || >=26.0.0";
    expect(satisfiesEngine("v22.22.2", range)).toBe(true);
    expect(satisfiesEngine("v22.22.1", range)).toBe(false);
    expect(satisfiesEngine("v23.0.0", range)).toBe(false);
    expect(satisfiesEngine("v24.18.0", range)).toBe(true);
    expect(satisfiesEngine("v26.1.0", range)).toBe(true);
  });

  it("refuses a range it cannot read rather than passing it", () => {
    expect(() => satisfiesEngine("v26.0.0", "~26.1")).toThrow(/cannot read the engines range/);
    expect(() => satisfiesEngine("v26.0.0", "26 - 28")).toThrow(/cannot read/);
  });
});

describe("nodeEngineRefusal", () => {
  it("names the running Node and the floor, both read rather than restated", () => {
    const refusal = nodeEngineRefusal({
      running: "v22.22.1",
      manifestPath: manifestWith({ node: ">=26" }),
    });
    expect(refusal).toContain("Node v22.22.1");
    expect(refusal).toContain("'>=26'");
    expect(
      nodeEngineRefusal({ running: "v26.15.0", manifestPath: manifestWith({ node: ">=26" }) }),
    ).toBeUndefined();
  });

  it("refuses a manifest with no floor instead of treating it as satisfied", () => {
    expect(nodeEngineRefusal({ running: "v26.0.0", manifestPath: manifestWith({}) })).toMatch(
      /declares no engines.node/,
    );
  });

  it("reads the repository's own floor by default", () => {
    const { engines } = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")) as {
      engines: { node: string };
    };
    expect(nodeEngineRefusal({ running: "v1.0.0" })).toContain(`'${engines.node}'`);
  });
});

describe("the gates refuse a Node below the floor", () => {
  const manifest = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")) as {
    scripts: Record<string, string>;
  };

  it("runs the check before anything else in pnpm verify", () => {
    expect(manifest.scripts["verify"]).toMatch(/^node scripts\/node-engine\.mjs /);
  });

  it("runs it from the vitest config every package's test task loads", () => {
    expect(readFileSync(join(REPO_ROOT, "vitest.config.ts"), "utf8")).toContain(
      "nodeEngineRefusal()",
    );
  });

  it("passes on the Node running this suite, which the config has already checked", () => {
    const output = execFileSync(process.execPath, [SCRIPT, "pnpm verify"], { encoding: "utf8" });
    expect(output).toBe("");
  });
});
