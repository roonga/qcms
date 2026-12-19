/** The builder's appearance editor is remembered as the assistant panel is: one layout cookie the server reads. */

export const APPEARANCE_PANE_COOKIE = "qcms-builder-appearance";

export const APPEARANCE_PANE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

/** The editor's column beside the preview. */
export const APPEARANCE_PANE_WIDTH = 320;

/**
 * From this width the editor is a column beside the preview and opens by default: it leaves the
 * preview its minimum and the assistant its default width. Below it the editor overlays the
 * preview, and opens only when asked.
 */
export const APPEARANCE_PANE_DOCKED_QUERY = "(min-width: 1280px)";

/** `open` unless the author closed the docked editor; an overlay is never remembered. */
export type AppearancePaneSetting = "open" | "closed";

export function parseAppearancePane(raw: string | undefined): AppearancePaneSetting {
  return raw === "closed" ? "closed" : "open";
}

export function appearancePaneCookie(setting: AppearancePaneSetting, secure: boolean): string {
  const attributes = [
    `${APPEARANCE_PANE_COOKIE}=${setting}`,
    "Path=/",
    `Max-Age=${String(APPEARANCE_PANE_MAX_AGE_SECONDS)}`,
    "SameSite=Lax",
  ];
  if (secure) attributes.push("Secure");
  return attributes.join("; ");
}
