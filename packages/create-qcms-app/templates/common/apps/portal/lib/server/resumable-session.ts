import { getSessionStatus } from "./api";
import { readFormSession } from "./session-cookie";

/**
 * The address of this browser's own open session on this form, or `undefined`. Asked of
 * the API with the held token, so a cookie the API would refuse offers nothing. A form
 * closed since offers nothing either, as a link opened again would not resume (SEC-2).
 */
export async function resumableSession(formSlug: string): Promise<string | undefined> {
  const held = await readFormSession(formSlug);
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
