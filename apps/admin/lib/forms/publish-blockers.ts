import { textOf } from "../questions/definition.ts";

import { stepPins } from "./draft.ts";
import { locationLabel, locationOf, messageForIssue } from "./issues.ts";
import type { DraftForm, FormIssue, PinnableQuestion } from "./types.ts";

const UNPUBLISHED_PIN = "UNPUBLISHED_QUESTION_PIN";

export interface BlockingPin {
  readonly questionId: string;
  readonly version: number;
}

export interface BlockingQuestion extends BlockingPin {
  /** The question's label, or its identifier when the library read did not name it. */
  readonly label: string;
}

export interface BlockingIssue {
  readonly key: string;
  readonly message: string;
  readonly location: string;
}

/** What stops the stored draft from publishing, known before the wizard's first step. */
export interface PublishBlockers {
  readonly questions: readonly BlockingQuestion[];
  readonly issues: readonly BlockingIssue[];
}

export interface PublishQuestionsState {
  readonly status: "done" | "error";
  readonly published: number;
  readonly message?: string;
}

export function blockerCount(blockers: PublishBlockers): number {
  return blockers.questions.length + blockers.issues.length;
}

function pinnedVersion(draft: DraftForm, questionId: string): number | undefined {
  for (const step of draft.steps) {
    const pin = stepPins(step).find((candidate) => candidate.questionId === questionId);
    if (pin !== undefined) return pin.version;
  }
  return undefined;
}

/** The unpublished question versions the draft pins, once each, in the order the kernel reported them. */
export function unpublishedPins(
  issues: readonly FormIssue[],
  draft: DraftForm,
): readonly BlockingPin[] {
  const pins = new Map<string, BlockingPin>();
  for (const issue of issues) {
    const questionId = issue.path?.question;
    if (issue.code !== UNPUBLISHED_PIN || questionId === undefined) continue;
    const version = issue.path?.version ?? pinnedVersion(draft, questionId);
    if (version === undefined || pins.has(questionId)) continue;
    pins.set(questionId, { questionId, version });
  }
  return [...pins.values()];
}

export function publishBlockers(
  issues: readonly FormIssue[],
  draft: DraftForm,
  library: readonly PinnableQuestion[],
): PublishBlockers {
  const pins = unpublishedPins(issues, draft);
  const resolvable = new Set(pins.map((pin) => pin.questionId));
  const questions = pins.map((pin) => {
    const found = library.find((question) => question.questionId === pin.questionId);
    const label = textOf(found?.label ?? undefined, draft.defaultLocale).trim();
    return { ...pin, label: label === "" ? pin.questionId : label };
  });
  const rest = issues.filter(
    (issue) => issue.code !== UNPUBLISHED_PIN || !resolvable.has(issue.path?.question ?? ""),
  );
  return {
    questions,
    issues: rest.map((issue, index) => ({
      key: `${issue.code}:${locationOf(issue)}:${String(index)}`,
      message: messageForIssue(issue, draft),
      location: locationLabel(issue, draft),
    })),
  };
}

export function questionHref(pin: BlockingPin): string {
  return `/questions/${encodeURIComponent(pin.questionId)}?v=${String(pin.version)}`;
}
