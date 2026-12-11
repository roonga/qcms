import { createHash } from "node:crypto";

import { ACTION_KINDS } from "../src/features/agent/actions/registry.js";
import { buildSystemPrompt } from "../src/features/agent/system-prompt.js";
import { TOOLS } from "../src/features/agent/tools/registry.js";

function byName(a: { name: string }, b: { name: string }): number {
  if (a.name === b.name) return 0;
  return a.name < b.name ? -1 : 1;
}

/** The texts the model reads that a prompt-version bump is meant to cover, in a fixed order. */
export function fingerprintParts(): { name: string; text: string }[] {
  return [
    { name: "system", text: buildSystemPrompt() },
    ...Object.entries(TOOLS)
      .map(([name, def]) => ({ name: `tool:${name}`, text: def.description }))
      .sort(byName),
    ...Object.entries(ACTION_KINDS)
      .map(([kind, def]) => ({ name: `action:${kind}`, text: def.description }))
      .sort(byName),
  ];
}

/** SHA-256 over the assembled system prompt and every tool and action-kind description. */
export function promptFingerprint(): string {
  const hash = createHash("sha256");
  for (const part of fingerprintParts()) {
    hash.update(JSON.stringify([part.name, part.text]));
    hash.update("\n");
  }
  return hash.digest("hex");
}
