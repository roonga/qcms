/**
 * Which question a navigation out of the builder asks while questions are proposed: before the
 * publish wizard, whether to save them first; anywhere else, whether to save, keep or discard.
 */
export type HeldLeave = "publish" | "leave";

export function heldLeave(
  builderPath: string,
  target: string,
  heldCount: number,
): HeldLeave | undefined {
  if (heldCount === 0) return undefined;
  const pathname = target.split(/[?#]/u)[0] ?? target;
  if (pathname === builderPath) return undefined;
  const formPath = builderPath.replace(/\/build$/u, "");
  return pathname === `${formPath}/publish` ? "publish" : "leave";
}
