import { builderPath, NEW_FORM_PATH } from "../shell/modes.ts";

import { FORM_TABS, formTabHref } from "./form-tabs.ts";

/** Per tab, so a second tab's journey never decides where this one returns to. */
export const BUILDER_RETURN_KEY = "qcms-builder-return";

/** The top bar element the build screen draws its own actions into. */
export const BUILDER_ACTIONS_SLOT_ID = "qcms-builder-actions";

/** Only resolves a recorded relative address; nothing is fetched from it. */
const PARSE_BASE = "https://qcms.invalid";

function formPage(formId: string): string {
  return `/forms/${encodeURIComponent(formId)}`;
}

/**
 * Where the publish wizard sends the author back to, `undefined` when no `returnTo` was asked for.
 * Only this form's own build screen is honoured, compared as an exact path, so an absolute,
 * protocol-relative or re-encoded address, or another form's builder, falls back to the form page.
 */
export function publishReturnHref(
  formId: string,
  raw: string | readonly string[] | undefined,
): string | undefined {
  if (raw === undefined) return undefined;
  // Several values are never one path, so joining them can only fail the comparison.
  const value = typeof raw === "string" ? raw : raw.join("&");
  return value === builderPath(formId) ? value : formPage(formId);
}

/** The form's own authoring screens, the only places the Editor tab lands. */
function isFormScreen(pathname: string, formId: string): boolean {
  return FORM_TABS.some((tab) => pathname === formTabHref(formId, tab));
}

/**
 * Where the Editor tab goes from the Assistant: the New form screen before the form exists, else the
 * screen of this form the tab came from, else Form details.
 */
export function editByHandHref(formId: string | null, cameFrom: string | null = null): string {
  if (formId === null) return NEW_FORM_PATH;
  if (cameFrom === null || !cameFrom.startsWith("/") || cameFrom.startsWith("//")) {
    return formPage(formId);
  }
  let url: URL;
  try {
    url = new URL(cameFrom, PARSE_BASE);
  } catch {
    return formPage(formId);
  }
  if (url.origin !== PARSE_BASE || !isFormScreen(url.pathname, formId)) {
    return formPage(formId);
  }
  return `${url.pathname}${url.search}`;
}

/** The address a later return may land on, or `undefined` for a build route, which is never one. */
export function rememberedBuilderReturn(pathname: string, search: string): string | undefined {
  if (pathname.endsWith("/build")) return undefined;
  return `${pathname}${search}`;
}

export function openPreviewHref(formId: string): string {
  return `${formPage(formId)}/preview`;
}

export function builderPublishHref(formId: string): string {
  return `${formPage(formId)}/publish?returnTo=${encodeURIComponent(builderPath(formId))}`;
}

/** Dispatched on `window` once a card has started a draft, so the builder reads the form again. */
export const BUILDER_DRAFT_STARTED = "qcms:builder-draft-started";
