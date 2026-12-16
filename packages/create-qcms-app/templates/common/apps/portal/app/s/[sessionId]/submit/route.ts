import { NextResponse } from "next/server";

import { submitSession } from "@/lib/server/api";
import { currentBasePath } from "@/lib/server/environment";
import { apiErrorResponse, isSameOriginPost, writeReceiptCookie } from "@/lib/server/route-helpers";
import { rememberCompletionAppearance } from "@/lib/server/session-appearance";
import { clearSessionToken, readSessionToken } from "@/lib/server/session-cookie";

export async function POST(
  request: Request,
  ctx: { params: Promise<{ sessionId: string }> },
): Promise<NextResponse> {
  // Check origin before reading the session cookie so cross-site callers never reach credentials.
  if (!isSameOriginPost(request)) {
    return NextResponse.json({ error: { code: "forbidden" } }, { status: 403 });
  }
  const { sessionId } = await ctx.params;
  const token = await readSessionToken(sessionId);
  if (token === undefined) {
    return NextResponse.json({ error: { code: "unauthorized" } }, { status: 401 });
  }
  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = await request.json();
    if (parsed !== null && typeof parsed === "object") body = parsed as Record<string, unknown>;
  } catch {
    // A body-less submit is legitimate; keep the empty object.
  }
  try {
    const receipt = await submitSession(sessionId, token, body);
    await writeReceiptCookie(receipt);
    await rememberCompletionAppearance(sessionId, token);
    await clearSessionToken(sessionId);
    // Prefixed: the browser follows this itself, so an unprefixed path would move a
    // non-prod respondent onto `prod`'s surface (Q21).
    return NextResponse.json({ ok: true, redirect: `${await currentBasePath()}/done` });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
