/** The rows a page's bulk erase acts on: only ids on the page shown, in its order. */
export function toggleSelected(
  selected: readonly string[],
  pageIds: readonly string[],
  id: string,
  on: boolean,
): readonly string[] {
  const next = new Set(selected);
  if (on) next.add(id);
  else next.delete(id);
  return pageIds.filter((entry) => next.has(entry));
}

export function toggleAllSelected(pageIds: readonly string[], on: boolean): readonly string[] {
  return on ? [...pageIds] : [];
}

export type PageSelection = "none" | "some" | "all";

export function pageSelection(
  selected: readonly string[],
  pageIds: readonly string[],
): PageSelection {
  if (selected.length === 0) return "none";
  return pageIds.every((id) => selected.includes(id)) ? "all" : "some";
}

/** The typed confirmation is the form's identifier exactly, ignoring only surrounding space. */
export function isBulkEraseConfirmed(typed: string, identifier: string): boolean {
  return identifier !== "" && typed.trim() === identifier;
}
