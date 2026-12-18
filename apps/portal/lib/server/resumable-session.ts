import { getSessionStatus } from "./api";
import { linkKey, type HeldSession } from "./cookie-options";
import { readFormSession, readLinkSession } from "./session-cookie";

/**
 * The address of this browser's own open session on this form, or `undefined`. Asked of
 * the API with the held token, so a cookie the API would refuse offers nothing. A form
 * closed since offers nothing either, as a link opened again would not resume (SEC-2).
 */
export async function resumableSession(formSlug: string): Promise<string | undefined> {
  return resumable(await readFormSession(formSlug));
}

/** The same, for the session a secure link started in this browser, found by its digest. */
export async function resumableLinkSession(token: string): Promise<string | undefined> {
  return resumable(await readLinkSession(await linkKey(token)));
}

async function resumable(held: HeldSession | undefined): Promise<string | undefined> {
  if (held === undefined) return undefined;
  try {
    const session = await getSessionStatus(held.sessionId, held.token);
    const open = session.status === "created" || session.status === "in_progress";
    if (!open || session.formOpen !== true || Date.parse(session.expiresAt) <= Date.now()) {
      return undefined;
    }
  } catch {
    return undefined;
  }
  return `/s/${encodeURIComponent(held.sessionId)}`;
}
