import { revokeOtherSessions } from "@/lib/server/my-account";
import {
  isSameOriginPost,
  redirectAfterPost,
  redirectWithGenericFailure,
} from "@/lib/server/route-helpers";
import { requireAdminSessionForRequest } from "@/lib/server/session";

const SETTINGS_PATH = "/settings";
const SECTION = "#sessions";

/* No password: the act can only narrow what a session reaches, and the API audits it. */
export async function POST(request: Request): Promise<Response> {
  if (!isSameOriginPost(request))
    return redirectWithGenericFailure(SETTINGS_PATH, "sessionsError", SECTION);

  const session = await requireAdminSessionForRequest();
  if (session instanceof Response) return session;

  const revoked = await revokeOtherSessions(session);
  if (!revoked.ok) return redirectWithGenericFailure(SETTINGS_PATH, "sessionsError", SECTION);

  return redirectAfterPost(`${SETTINGS_PATH}?sessionsSignedOut=1${SECTION}`);
}
