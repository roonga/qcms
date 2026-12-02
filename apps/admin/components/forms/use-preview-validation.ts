import { useCallback, useState } from "react";

import {
  NO_PROBLEMS,
  formProblems,
  stepProblems,
  type FormProblem,
  type StepProblems,
} from "@/lib/forms/preview-validation";
import type { PreviewView, PreviewViewNarrowing } from "@/lib/forms/preview-views";
import type { DraftPreviewState } from "@/lib/forms/builder-state";
import type { DraftPreview } from "@/lib/forms/types";

/**
 * The preview holds back Continue and Submit on what the portal holds back. Errors show from the first
 * blocked press and follow the answers from then on, as the portal's do. Submit also holds the whole form
 * to account: it lists what is missing on any step, each entry linking to its step.
 */
export function usePreviewValidation(input: {
  readonly state: DraftPreviewState;
  readonly views: readonly PreviewView[];
  readonly narrowings: readonly (PreviewViewNarrowing | undefined)[];
  readonly index: number;
  readonly served: Readonly<Record<string, readonly string[]>>;
  readonly validate: () => Promise<DraftPreviewState | undefined>;
}) {
  const { state, views, narrowings, index, served, validate } = input;
  const [attempted, setAttempted] = useState(false);
  const [wholeForm, setWholeForm] = useState(false);
  const [summaryRequest, setSummaryRequest] = useState(0);

  const problemsIn = useCallback(
    (preview: DraftPreview | undefined): StepProblems => {
      const step = views[index]?.step;
      return preview === undefined || step === undefined
        ? NO_PROBLEMS
        : stepProblems({
            root: step.root as Parameters<typeof stepProblems>[0]["root"],
            stepId: step.stepId,
            flow: preview.flow,
            rosters: served,
            view: narrowings[index],
          });
    },
    [views, index, served, narrowings],
  );

  const formIn = useCallback(
    (preview: DraftPreview | undefined): readonly FormProblem[] =>
      preview === undefined
        ? []
        : formProblems({ views, narrowings, flow: preview.flow, rosters: served }),
    [views, narrowings, served],
  );

  /** Runs `proceed` when nothing holds the respondent back, and says so on screen when something does. */
  const advance = useCallback(
    async (proceed: () => void, options: { readonly wholeForm?: boolean } = {}): Promise<void> => {
      const next = await validate();
      if (next?.status !== "ok") return;
      const whole = options.wholeForm === true;
      const blocked = whole
        ? formIn(next.preview).length > 0
        : problemsIn(next.preview).entries.length > 0;
      if (blocked) {
        setAttempted(true);
        setWholeForm(whole);
        setSummaryRequest((count) => count + 1);
        return;
      }
      setAttempted(false);
      setWholeForm(false);
      proceed();
    },
    [validate, problemsIn, formIn],
  );

  const clear = useCallback(() => {
    setAttempted(false);
    setWholeForm(false);
    setSummaryRequest(0);
  }, []);

  /** Shows the step's own errors, as when a summary link has just stepped to a question. */
  const reveal = useCallback(() => {
    setAttempted(true);
    setWholeForm(false);
  }, []);

  const problems = attempted ? problemsIn(state.preview) : NO_PROBLEMS;
  const entries: readonly (FormProblem | StepProblems["entries"][number])[] =
    attempted && wholeForm ? formIn(state.preview) : problems.entries;

  return { problems, entries, wholeForm, summaryRequest, advance, clear, reveal };
}
