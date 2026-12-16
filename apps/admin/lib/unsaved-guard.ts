import { plainNavigation, type AnchorFacts, type ClickFacts } from "./shell/leave-operations.ts";

/**
 * The address a plain click on this anchor opens when that leaves the screen, or `undefined`
 * when it stays on it. Another path leaves; on the same path only a change to one of the
 * `watched` query parameters does, because the screen remounts its editor on that parameter.
 */
export function leavingHref(
  click: ClickFacts,
  anchor: AnchorFacts,
  current: string,
  watched: readonly string[],
  origin: string,
): string | undefined {
  const href = plainNavigation(click, anchor, origin);
  if (href === undefined) return undefined;
  const from = new URL(current, origin);
  const to = new URL(href, origin);
  if (to.pathname !== from.pathname) return href;
  const moved = watched.some((name) => to.searchParams.get(name) !== from.searchParams.get(name));
  return moved ? href : undefined;
}
