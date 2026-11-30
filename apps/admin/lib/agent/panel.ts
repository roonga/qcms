/** Persist only layout preferences so SSR can render the dock without a width flash. Conversations stay in memory. */

export const PANEL_COOKIE = "qcms-assistant";

export const PANEL_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

export const PANEL_ID = "qcms-assistant-panel";
export const ASSISTANT_BUTTON_ID = "qcms-assistant-button";

export const PANEL_MIN_WIDTH = 320;
export const PANEL_MAX_WIDTH = 560;
export const PANEL_DEFAULT_WIDTH = 400;

export const PANEL_WIDTH_CHOICES = [PANEL_MIN_WIDTH, PANEL_DEFAULT_WIDTH, PANEL_MAX_WIDTH] as const;

export const PANEL_WIDTH_STEP = 16;

/** The content column keeps bp-compact, so the panel gives way rather than widening the document. */
export const PANEL_CONTENT_MIN_WIDTH = 640;

/** The builder preview's own minimum, what the assistant pane gives way to beside it. */
export const BUILDER_PREVIEW_MIN_WIDTH = 480;

/** Below this the builder's assistant pane and preview become two tabs. */
export const BUILDER_TABS_QUERY = "(max-width: 63.999rem)";

/**
 * Where an open panel holds the rail hidden, and the dock keeps its default width as a ceiling
 * (Code Owner, 2026-10-24, issue #1133; `plan/agent-everywhere.md` section 4.2).
 */
export const PANEL_RAIL_HELD_QUERY = "(min-width: 1024px) and (max-width: 1279.9px)";

export interface PanelState {
  readonly open: boolean;
  readonly width: number;
}

export const CLOSED_PANEL: PanelState = { open: false, width: PANEL_DEFAULT_WIDTH };

/**
 * The widest the panel may be beside content that keeps `reserve` of the `available` space, under
 * `ceiling` where a layout rules one. Never below the panel minimum: a window too narrow for both
 * switches layout instead.
 */
export function panelWidthLimit(
  available: number,
  reserve: number,
  ceiling: number = PANEL_MAX_WIDTH,
): number {
  const top = Math.min(PANEL_MAX_WIDTH, ceiling);
  if (!Number.isFinite(available) || !Number.isFinite(reserve)) return top;
  return Math.max(PANEL_MIN_WIDTH, Math.min(top, Math.floor(available - reserve)));
}

export function clampPanelWidth(width: number, limit: number = PANEL_MAX_WIDTH): number {
  const top = panelWidthLimit(limit, 0);
  if (!Number.isFinite(width)) return Math.min(top, PANEL_DEFAULT_WIDTH);
  return Math.min(top, Math.max(PANEL_MIN_WIDTH, Math.round(width)));
}

export function parsePanelState(raw: string | undefined): PanelState {
  if (raw === undefined) return CLOSED_PANEL;
  const [state, width] = raw.split(":");
  return { open: state === "open", width: clampPanelWidth(Number(width)) };
}

export function serializePanelState(state: PanelState): string {
  return `${state.open ? "open" : "closed"}:${String(clampPanelWidth(state.width))}`;
}

export function panelCookie(state: PanelState, secure: boolean): string {
  const attributes = [
    `${PANEL_COOKIE}=${serializePanelState(state)}`,
    "Path=/",
    `Max-Age=${String(PANEL_MAX_AGE_SECONDS)}`,
    "SameSite=Lax",
  ];
  if (secure) attributes.push("Secure");
  return attributes.join("; ");
}
