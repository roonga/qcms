import { NextResponse } from "next/server";

import { portalBaseUrl } from "@/lib/server/config";
import { currentBasePath } from "@/lib/server/environment";
import { linkChoicePath, redeemLink } from "@/lib/server/link-redemption";
import { isSameOriginPost } from "@/lib/server/route-helpers";

export async function POST(
  request: Request,
  ctx: { params: Promise<{ token: string }> },
): Promise<NextResponse> {
  const { token } = await ctx.params;
  if (!isSameOriginPost(request)) {
    return NextResponse.redirect(
      new URL(linkChoicePath(await currentBasePath(), token), portalBaseUrl()),
      303,
    );
  }
  return redeemLink(token, { resume: false });
}
