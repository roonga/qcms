import { RAIL_FIELD, isRailSetting, railCookie } from "@/lib/rail";
import { secureCookies } from "@/lib/server/config";
import { formField, preferencePost } from "@/lib/server/preference-post";

/** The side rail's collapse without scripting: the cookie the scripted toggle writes. */
export async function POST(request: Request): Promise<Response> {
  return preferencePost(request, (form) => {
    const setting = formField(form, RAIL_FIELD);
    return isRailSetting(setting) ? [railCookie(setting, secureCookies())] : [];
  });
}
