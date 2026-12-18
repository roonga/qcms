/**
 * Browser history for the hydrated flow (ADR-28): each view reached is one entry addressed
 * by its cursor, so reloading an entry serves the same view through the page's `?step`.
 */

const STATE_KEY = "qcmsStep";

/** The address of one view: the cursor the rail and the no-JS path already use. */
export function viewAddress(basePath: string, sessionId: string, cursor: number): string {
  return `${basePath}/s/${encodeURIComponent(sessionId)}?step=${String(cursor)}`;
}

export function viewState(cursor: number): Record<string, number> {
  return { [STATE_KEY]: cursor };
}

/** The cursor a history entry names, from its state or else its address, if it names one. */
export function entryCursor(state: unknown, href: string): number | undefined {
  if (typeof state === "object" && state !== null) {
    const held = (state as Record<string, unknown>)[STATE_KEY];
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

export type Traversal = "none" | "back" | "forward";

/** Back goes to the entry's view; Forward only ever takes the Continue gate once. */
export function traversal(shown: number, target: number | undefined): Traversal {
  if (target === undefined || target === shown) return "none";
  return target < shown ? "back" : "forward";
}
