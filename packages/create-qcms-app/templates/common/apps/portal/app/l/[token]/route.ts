import type { NextResponse } from "next/server";

import { redeemLink } from "@/lib/server/link-redemption";

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ token: string }> },
): Promise<NextResponse> {
  const { token } = await ctx.params;
  return redeemLink(token, { resume: true });
}
