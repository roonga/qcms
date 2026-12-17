import { NextResponse } from "next/server";

import { linkErrorKind } from "../link-error";
import { ApiError, startLinkSession } from "./api";
import { portalBaseUrl } from "./config";
import { linkKey, maxAgeFrom } from "./cookie-options";
import { currentBasePath } from "./environment";
import { heldSessionTokens, writeSessionCookie } from "./session-cookie";

/** Where a link's choice between its resumed session and a fresh start is offered. */
export function linkChoicePath(basePath: string, token: string): string {
  return `${basePath}/l/${encodeURIComponent(token)}/choose`;
}

/**
 * Opens a secure link. With `resume`, the API resumes the session this link started in
 * this browser, if any (SEC-2); a reusable link then offers Continue or Start again rather
 * than landing a shared browser in someone else's session. Without it, the link starts
 * afresh, which only a reusable link can still do.
 */
export async function redeemLink(
  token: string,
  options: { readonly resume: boolean; readonly challengeToken?: string },
): Promise<NextResponse> {
  const basePath = await currentBasePath();
  const key = await linkKey(token);
  let session;
  try {
    const resumeTokens = options.resume ? await heldSessionTokens(key) : [];
    session = await startLinkSession({
      token,
      ...(resumeTokens.length === 0 ? {} : { resumeTokens }),
      ...(options.challengeToken === undefined ? {} : { challengeToken: options.challengeToken }),
    });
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
  const next =
    options.resume && session.restartable === true
      ? linkChoicePath(basePath, token)
      : `${basePath}/s/${session.sessionId}`;
  return NextResponse.redirect(new URL(next, portalBaseUrl()), 303);
}
