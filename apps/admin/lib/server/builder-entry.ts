import { mayBuildForm } from "@/lib/forms/build-access";
import type { FormDetail } from "@/lib/forms/types";
import { builderPath } from "@/lib/shell/modes";

import { agentAuthoringEnabled } from "./agent";

/** The agent builder's address for a form's own screens, where the caller may build it there. */
export function builderHrefFor(
  form: Pick<FormDetail, "formId" | "canWriteDraft" | "workflow">,
): string | undefined {
  return agentAuthoringEnabled() && mayBuildForm(form) ? builderPath(form.formId) : undefined;
}
