import { cookies, headers } from "next/headers";
import { cache } from "react";

import { contentLanguage } from "@roonga/qcms-ui/messages";

import { getSessionStatus } from "./api";
import { secureCookies } from "./config";
import { PATH_HEADER } from "./environment";
import {
  isCompletionPath,
  NO_PORTAL_FORM,
  packPortalForm,
  parseFormAppearance,
  sessionIdFromPath,
  unpackPortalForm,
  type PortalForm,
} from "./form-appearance";
import { RECEIPT_MAX_AGE_SECONDS } from "./route-helpers";
import { readSessionToken } from "./session-cookie";

/** The completion page's copy of the submitted session's form; it lapses with the receipt. */
export const COMPLETION_APPEARANCE_COOKIE = "qcms_done_appearance";

/**
 * The form this request's session is pinned to: its frozen appearance and its own name,
 * or neither off a session page and when the session cannot be read. Read through the
 * session status, never a step serve, so the layout evaluates no flow and mints no
 * roster, and cached per request, the layout and `generateMetadata` both needing it.
 */
export const sessionPortalForm = cache(async (): Promise<PortalForm> => {
  const path = (await headers()).get(PATH_HEADER);
  if (isCompletionPath(path)) {
    return unpackPortalForm((await cookies()).get(COMPLETION_APPEARANCE_COOKIE)?.value);
  }
  const sessionId = sessionIdFromPath(path);
  if (sessionId === undefined) return NO_PORTAL_FORM;
  const token = await readSessionToken(sessionId);
  if (token === undefined) return NO_PORTAL_FORM;
  try {
    const status = await getSessionStatus(sessionId, token);
    const language = contentLanguage(status.formLocale);
    return {
      appearance: parseFormAppearance(status.appearance),
      name: status.formTitle ?? undefined,
      ...(language === undefined ? {} : { language }),
    };
  } catch {
    return NO_PORTAL_FORM;
  }
});

/**
 * Called on submit while the session token is still held, since the completion page has
 * none. A form the status cannot be read for clears any earlier form's copy.
 */
export async function rememberCompletionForm(sessionId: string, token: string): Promise<void> {
  let packed: string | undefined;
  try {
    const status = await getSessionStatus(sessionId, token);
    const language = contentLanguage(status.formLocale);
    packed = packPortalForm({
      appearance: parseFormAppearance(status.appearance),
      name: status.formTitle ?? undefined,
      ...(language === undefined ? {} : { language }),
    });
  } catch {
    packed = undefined;
  }
  const store = await cookies();
  if (packed === undefined) {
    store.delete(COMPLETION_APPEARANCE_COOKIE);
    return;
  }
  store.set(COMPLETION_APPEARANCE_COOKIE, packed, {
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookies(),
    path: "/",
    maxAge: RECEIPT_MAX_AGE_SECONDS,
  });
}
