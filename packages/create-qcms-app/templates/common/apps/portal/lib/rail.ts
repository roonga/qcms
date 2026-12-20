import { appearanceCookie } from "./appearance";

/** The side rail's collapse, kept beside the appearance choices and written the same way. */
export const RAIL_COOKIE = "qcms-rail";

export const RAIL_SETTINGS = ["shown", "hidden"] as const;
export type RailSetting = (typeof RAIL_SETTINGS)[number];

export const DEFAULT_RAIL: RailSetting = "shown";

/** On `<html>`, so the server render already carries the collapse and nothing flashes. */
export const RAIL_ATTRIBUTE = "data-rail";

export const RAIL_ROUTE = "/appearance/rail";

export const RAIL_FIELD = "rail";

export const RAIL_PANEL_ID = "qcms-rail-panel";
export const RAIL_LIST_ID = "qcms-rail-list";
export const RAIL_COLLAPSE_ID = "qcms-rail-collapse";
export const RAIL_EXPAND_ID = "qcms-rail-expand";

export function parseRailSetting(raw: string | undefined): RailSetting {
  return raw === "hidden" ? "hidden" : DEFAULT_RAIL;
}

export function isRailSetting(raw: string | undefined): raw is RailSetting {
  return RAIL_SETTINGS.some((setting) => setting === raw);
}

export function railCookie(setting: RailSetting, secure: boolean): string {
  return appearanceCookie(RAIL_COOKIE, setting, secure);
}
