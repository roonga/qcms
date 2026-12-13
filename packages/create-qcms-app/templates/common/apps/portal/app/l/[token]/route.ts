import { NextResponse } from "next/server";

import { linkErrorKind } from "../../../lib/link-error";
import { maxAgeFrom } from "../../../lib/server/cookie-options";
import { ApiError, startLinkSession } from "@/lib/server/api";
import { portalBaseUrl } from "@/lib/server/config";
import { currentBasePath } from "@/lib/server/environment";
import { writeSessionToken } from "@/lib/server/session-cookie";

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ token: string }> },
): Promise<NextResponse> {
  const { token } = await ctx.params;
  const basePath = await currentBasePath();
  try {
    const session = await startLinkSession({ token });
    await writeSessionToken(session.sessionToken, maxAgeFrom(session.expiresAt, new Date()));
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
