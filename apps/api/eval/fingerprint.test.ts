import { describe, expect, it } from "vitest";

import { ACTION_KINDS } from "../src/features/agent/actions/registry.js";
import { TOOLS } from "../src/features/agent/tools/registry.js";
import { fingerprintParts, promptFingerprint } from "./fingerprint.js";

describe("the prompt fingerprint", () => {
  it("is a stable SHA-256 hex digest", () => {
    expect(promptFingerprint()).toMatch(/^[0-9a-f]{64}$/u);
    expect(promptFingerprint()).toBe(promptFingerprint());
  });

  it("covers the system prompt, every tool and every action kind", () => {
    const names = fingerprintParts().map((part) => part.name);

    expect(names).toHaveLength(1 + Object.keys(TOOLS).length + Object.keys(ACTION_KINDS).length);
    expect(names[0]).toBe("system");
    expect(names).toContain("tool:propose_plan");
    expect(names.some((name) => name.startsWith("action:"))).toBe(true);
    expect(new Set(names).size).toBe(names.length);
  });
});
