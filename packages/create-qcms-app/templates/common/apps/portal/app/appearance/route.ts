import { fontChoices } from "@roonga/qcms-ui/fonts";

import { appearanceCookiesFor } from "@/lib/appearance";
import { parseAppearanceChoice } from "@/lib/server/appearance-form";
import { secureCookies } from "@/lib/server/config";
import { preferencePost } from "@/lib/server/preference-post";

export async function POST(request: Request): Promise<Response> {
  return preferencePost(request, (form) => {
    // The whole registry: a form's face can sit outside the deployment's list, and the
    // layout drops a saved face wherever its menu does not offer it.
    const offered = fontChoices().map((entry) => entry.key);
    return appearanceCookiesFor(parseAppearanceChoice(form, offered), secureCookies());
  });
}
