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
 * Opens a secure link. With `resume`, a session this link started here is resumed and a
 * reusable link offers Continue or Start again instead (SEC-2). Without it, the link starts
 * afresh. Neither sends a challenge token: the link path has no challenge step.
 */
export async function redeemLink(
  token: string,
  options: { readonly resume: boolean },
): Promise<NextResponse> {
  const basePath = await currentBasePath();
  const key = await linkKey(token);
  let session;
  try {
    const resumeTokens = options.resume ? await heldSessionTokens(key) : [];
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
  const next =
    options.resume && session.restartable === true
      ? linkChoicePath(basePath, token)
      : `${basePath}/s/${session.sessionId}`;
  // Standalone Docker requests carry the internal bind address, not the public origin.
  return NextResponse.redirect(new URL(next, portalBaseUrl()), 303);
}
