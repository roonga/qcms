import { NextResponse } from "next/server";

import { linkErrorKind } from "../../../lib/link-error";
import { maxAgeFrom } from "../../../lib/server/cookie-options";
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
  try {
    // The API reads these only for a link already used, to resume this browser's own
    // session from it (SEC-2).
    const resumeTokens = await heldSessionTokens();
    const session = await startLinkSession(
      resumeTokens.length === 0 ? { token } : { token, resumeTokens },
    );
    await writeSessionCookie(session, maxAgeFrom(session.expiresAt, new Date()));
    // Standalone Docker requests carry the internal bind address, not the public origin.
    return NextResponse.redirect(
      new URL(`${basePath}/s/${session.sessionId}`, portalBaseUrl()),
      303,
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
}
