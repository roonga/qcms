import { NextResponse } from "next/server";

import { linkErrorKind } from "../../../lib/link-error";
import { linkKey, maxAgeFrom } from "../../../lib/server/cookie-options";
import { ApiError, startLinkSession } from "@/lib/server/api";
import { portalBaseUrl } from "@/lib/server/config";
import { currentBasePath } from "@/lib/server/environment";
import { heldSessionTokens, writeSessionCookie } from "@/lib/server/session-cookie";

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ token: string }> },
): Promise<NextResponse> {
  const { token } = await ctx.params;
  const basePath = await currentBasePath();
  const key = await linkKey(token);
  let session;
  try {
    // The API resumes the one that names this link's own open session, if any (SEC-2).
    const resumeTokens = await heldSessionTokens(key);
    session = await startLinkSession(
      resumeTokens.length === 0 ? { token } : { token, resumeTokens },
    );
  } catch (error) {
    const kind =
      error instanceof ApiError
        ? linkErrorKind(error.code, error.status)
        : linkErrorKind(undefined);
    return NextResponse.redirect(
      new URL(`${basePath}/link-error?kind=${kind}`, portalBaseUrl()),
      303,
    );
  }
  await writeSessionCookie({ ...session, linkKey: key }, maxAgeFrom(session.expiresAt, new Date()));
  // Standalone Docker requests carry the internal bind address, not the public origin.
  return NextResponse.redirect(new URL(`${basePath}/s/${session.sessionId}`, portalBaseUrl()), 303);
}
