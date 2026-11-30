import { useCallback, useState } from "react";

import { NO_PROBLEMS, stepProblems, type StepProblems } from "@/lib/forms/preview-validation";
import type { PreviewViewNarrowing } from "@/lib/forms/preview-views";
import type { DraftPreviewState } from "@/lib/forms/builder-state";
import type { CompiledStep, DraftPreview } from "@/lib/forms/types";

/**
 * The preview holds back Continue and Submit on what the portal holds back. Errors show from the first
 * blocked press and follow the answers from then on, as the portal's do.
 */
export function usePreviewValidation(input: {
  readonly state: DraftPreviewState;
  readonly step: CompiledStep | undefined;
  readonly served: Readonly<Record<string, readonly string[]>>;
  readonly view: PreviewViewNarrowing | undefined;
  readonly validate: () => Promise<DraftPreviewState | undefined>;
}) {
  const { state, step, served, view, validate } = input;
  const [attempted, setAttempted] = useState(false);
  const [summaryRequest, setSummaryRequest] = useState(0);

  const problemsIn = useCallback(
    (preview: DraftPreview | undefined): StepProblems =>
      preview === undefined || step === undefined
        ? NO_PROBLEMS
        : stepProblems({
            root: step.root as Parameters<typeof stepProblems>[0]["root"],
            stepId: step.stepId,
            flow: preview.flow,
            rosters: served,
            view,
          }),
    [step, served, view],
  );

  /** Runs `proceed` when nothing holds the respondent back, and says so on screen when something does. */
  const advance = useCallback(
    async (proceed: () => void): Promise<void> => {
      const next = await validate();
      if (next?.status !== "ok") return;
      if (problemsIn(next.preview).entries.length > 0) {
        setAttempted(true);
        setSummaryRequest((count) => count + 1);
        return;
      }
      setAttempted(false);
      proceed();
    },
    [validate, problemsIn],
  );

  const clear = useCallback(() => {
    setAttempted(false);
    setSummaryRequest(0);
  }, []);

  return {
    problems: attempted ? problemsIn(state.preview) : NO_PROBLEMS,
    summaryRequest,
    advance,
    clear,
  };
}
