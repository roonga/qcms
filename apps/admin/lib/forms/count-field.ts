import type { MessageKey } from "../i18n/index.ts";
import type { DraftGroup, DraftStep } from "./types.ts";
import { isDraftGroup } from "./types.ts";

export type CountParse =
  | { readonly ok: true; readonly value: number | undefined }
  | { readonly ok: false; readonly error: MessageKey; readonly floor: number };

/**
 * Read a count box as typed. A refusal keeps the author's text and says why, rather than
 * snapping back to the last value or clamping to the floor.
 */
export function parseCountText(text: string, floor: number, optional: boolean): CountParse {
  const trimmed = text.trim();
  if (trimmed === "") {
    return optional
      ? { ok: true, value: undefined }
      : { ok: false, error: "forms.group.countRequired", floor };
  }
  if (!/^\d+$/u.test(trimmed)) return { ok: false, error: "forms.group.countWhole", floor };
  const value = Number.parseInt(trimmed, 10);
  if (value < floor) return { ok: false, error: "forms.group.countAtLeast", floor };
  return { ok: true, value };
}

/** The group earlier in the step that already paginates it, which leaves this one on a single page. */
export function earlierPaginatingGroup(step: DraftStep, groupId: string): DraftGroup | undefined {
  for (const item of step.items) {
    if (!isDraftGroup(item)) continue;
    if (item.groupId === groupId) return undefined;
    if (item.presentation === "perInstanceStep") return item;
  }
  return undefined;
}
