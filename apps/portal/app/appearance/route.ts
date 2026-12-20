import { fontChoices } from "@roonga/qcms-ui/fonts";

import { appearanceCookiesFor } from "@/lib/appearance";
import { parseAppearanceChoice } from "@/lib/server/appearance-form";
import { secureCookies } from "@/lib/server/config";
import { preferencePost, preferenceRefusal } from "@/lib/server/preference-post";
import { isSameOriginPost } from "@/lib/server/route-helpers";

export async function POST(request: Request): Promise<Response> {
  // Check origin before reading the request: a cross-site caller must not choose even the
  // refusal's redirect target.
  if (!isSameOriginPost(request)) return preferenceRefusal();
  return preferencePost(request, (form) => {
    // The whole registry: a form's face can sit outside the deployment's list, and the
    // layout drops a saved face wherever its menu does not offer it.
    const offered = fontChoices().map((entry) => entry.key);
    return appearanceCookiesFor(parseAppearanceChoice(form, offered), secureCookies());
  });
}
