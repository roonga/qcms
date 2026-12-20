import { mayBuildForm } from "../forms/build-access.ts";
import type { FormDetail } from "../forms/types.ts";
import { builderPath } from "../shell/modes.ts";

import { agentAuthoringEnabled } from "./agent.ts";

/** The agent builder's address for a form's own screens, where the caller may build it there. */
export function builderHrefFor(
  form: Pick<FormDetail, "formId" | "canWriteDraft" | "workflow">,
): string | undefined {
  return agentAuthoringEnabled() && mayBuildForm(form) ? builderPath(form.formId) : undefined;
}
