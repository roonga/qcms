import type { LocalizedText } from "../questions/types.ts";
import { textOf } from "../questions/definition.ts";

/** The title a published version gave a step, read from its frozen definition; `undefined` when it gave none. */
export function snapshotStepTitle(definition: unknown, stepId: string): string | undefined {
  if (typeof definition !== "object" || definition === null) return undefined;
  const steps = (definition as { readonly steps?: unknown }).steps;
  if (!Array.isArray(steps)) return undefined;
  for (const step of steps as readonly unknown[]) {
    if (typeof step !== "object" || step === null) continue;
    const { stepId: id, title } = step as { readonly stepId?: unknown; readonly title?: unknown };
    if (id !== stepId || typeof title !== "object" || title === null) continue;
    const text = textOf(title as LocalizedText);
    return text === "" ? undefined : text;
  }
  return undefined;
}
