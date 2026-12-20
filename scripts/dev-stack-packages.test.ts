import { existsSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

// The launcher loads both packages by URL and calls them through untyped bindings, so a
// rename in either reaches it only when somebody boots the dev stack by hand.
const LAUNCHER = new URL("dev-stack.mjs", import.meta.url);
const ENTRIES = [
  { receiver: "db", entry: new URL("../packages/db/dist/index.js", import.meta.url), least: 8 },
  { receiver: "core", entry: new URL("../packages/core/dist/index.js", import.meta.url), least: 2 },
];

const SOURCE = readFileSync(LAUNCHER, "utf8");

function referenced(receiver: string): string[] {
  const names = new Set<string>();
  const pattern = new RegExp(`\\b${receiver}\\.([A-Za-z_$][\\w$]*)`, "gu");
  for (const [, name] of SOURCE.matchAll(pattern)) if (name !== undefined) names.add(name);
  return [...names].sort((left, right) => left.localeCompare(right));
}

describe.each(ENTRIES)(
  "the launcher's untyped calls into $receiver (issue #990 class)",
  ({ receiver, entry, least }) => {
    it("names only members the built package still exports", async () => {
      expect(
        existsSync(entry),
        `${entry.pathname} is missing: run pnpm build before this suite`,
      ).toBe(true);
      const names = referenced(receiver);
      expect(names.length).toBeGreaterThanOrEqual(least);
      const exported = (await import(entry.href)) as Record<string, unknown>;
      expect(names.filter((name) => exported[name] === undefined)).toEqual([]);
    });
  },
);
