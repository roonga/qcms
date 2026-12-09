/** A form's authoring screens, in the order its tabs offer them. */
export const FORM_TABS = ["builder", "rules", "preview", "versions"] as const;
export type FormTab = (typeof FORM_TABS)[number];

/** Where one tab lives. */
export function formTabHref(formId: string, tab: FormTab): string {
  const base = `/forms/${encodeURIComponent(formId)}`;
  return tab === "builder" ? base : `${base}/${tab}`;
}

/**
 * The tab an address is on, or `undefined` where the address draws no tabs. Publish and Move form
 * are sub-actions of Form details, entered from its heading row, so it stays the current tab there.
 * The agent builder and New form are not screens of one form.
 */
export function formTabOf(pathname: string | null): FormTab | undefined {
  const segments = (pathname ?? "").split("/").filter((segment) => segment !== "");
  if (segments[0] !== "forms" || segments[1] === undefined || segments[1] === "new") {
    return undefined;
  }
  const section = segments[2];
  if (section === undefined || section === "publish" || section === "move") return "builder";
  return FORM_TABS.find((tab) => tab === section);
}
