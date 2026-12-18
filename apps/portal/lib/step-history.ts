/**
 * Browser history for the hydrated flow (ADR-28): each view reached is one entry addressed
 * by its cursor, so reloading an entry serves the same view through the page's `?step`.
 */

const STEP_KEY = "qcmsStep";
const ENTRY_KEY = "qcmsEntry";

/** The address of one view: the cursor the rail and the no-JS path already use. */
export function viewAddress(basePath: string, sessionId: string, cursor: number): string {
  return `${basePath}/s/${encodeURIComponent(sessionId)}?step=${String(cursor)}`;
}

/** An entry's state: the view it names and where it sits among the flow's entries. */
export function viewState(cursor: number, position: number): Record<string, number> {
  return { [STEP_KEY]: cursor, [ENTRY_KEY]: position };
}

/** The cursor a history entry names, from its state or else its address, if it names one. */
export function entryCursor(state: unknown, href: string): number | undefined {
  if (typeof state === "object" && state !== null) {
    const held = (state as Record<string, unknown>)[STEP_KEY];
    if (typeof held === "number" && Number.isInteger(held) && held >= 0) return held;
  }
  let raw: string | null;
  try {
    raw = new URL(href).searchParams.get("step");
  } catch {
    return undefined;
  }
  return raw !== null && /^\d{1,6}$/.test(raw) ? Number(raw) : undefined;
}

export function entryPosition(state: unknown): number | undefined {
  if (typeof state !== "object" || state === null) return undefined;
  const held = (state as Record<string, unknown>)[ENTRY_KEY];
  return typeof held === "number" && Number.isInteger(held) ? held : undefined;
}

export type Traversal = "none" | "back" | "forward";

/** Back goes to the entry's view; Forward only ever takes the Continue gate once. */
export function traversal(shown: number, target: number | undefined): Traversal {
  if (target === undefined || target === shown) return "none";
  return target < shown ? "back" : "forward";
}

/**
 * The `history.go` distance that undoes a refused move: back to the entry that was shown,
 * or one entry against the press when either entry carries no position.
 */
export function undoDistance(
  shownAt: number | undefined,
  nowAt: number | undefined,
  direction: "back" | "forward",
): number {
  if (shownAt !== undefined && nowAt !== undefined) return shownAt - nowAt;
  return direction === "forward" ? -1 : 1;
}
