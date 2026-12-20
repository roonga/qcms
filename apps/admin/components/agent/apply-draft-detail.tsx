"use client";

import { useBuilderAssist } from "@/lib/agent/builder-assist-bridge";
import { displayText } from "@/lib/agent/card-copy";
import {
  acceptedDraft,
  isPendingNewQuestionPin,
  pendingNewQuestionPins,
  proposalDiff,
  type DiffEntry,
} from "@/lib/forms/assist-diff";
import { ruleSentence, sentenceText } from "@/lib/forms/rule-sentence";
import { textOf } from "@/lib/questions/definition";
import type { QuestionDefinitionView } from "@/lib/questions/types";
import type { ReadState } from "@/lib/read-state";
import type { AgentDraftProposal } from "@/lib/forms/assist-stream";
import { messageForIssue } from "@/lib/forms/issues";
import {
  isDraftGroup,
  type DraftForm,
  type DraftStep,
  type FormIssue,
  type PinnableQuestion,
} from "@/lib/forms/types";
import { t, tPlural } from "@/lib/i18n/en";

import { IssueEntry } from "@/components/forms/validation-panel";

/* Keep blocking issues separate from advisory warnings so one count cannot imply both prevent publishing. */
export function ApplyDraftDetail({
  draft,
  id,
}: {
  readonly draft: AgentDraftProposal;
  readonly id: string;
}) {
  const builder = useBuilderAssist();
  const current = builder?.draft;
  const diff =
    current === undefined ? undefined : proposalDiff(current, draft.definition, draft.newQuestions);
  const pendingPins = pendingNewQuestionPins(draft.definition, draft.newQuestions);
  const createdBy = new Map((draft.createdBy ?? []).map((entry) => [entry.questionId, entry.step]));
  const titles = newQuestionTitles(draft.newQuestions);
  const proposed = current === undefined ? undefined : acceptedDraft(current, draft.definition);
  const library = knownQuestions(builder?.library, draft.newQuestions);
  // Several new questions block a publish for one reason, so the reason is said once.
  // A question the library already holds, still unpublished, blocks for the same reason.
  const fresh = draft.issues.filter(
    (issue) =>
      isPendingNewQuestionPin(issue, pendingPins) ||
      (issue.code === UNPUBLISHED_PIN && issue.path?.question !== undefined),
  );
  const grouped = fresh.length > 1 ? fresh : [];
  const rest = draft.issues.filter((issue) => !grouped.includes(issue));
  const unpublished = new Set(grouped.map((issue) => issue.path?.question ?? ""));
  // The ones this plan adds have a step of their own above; the others are named here.
  const alreadyHeld = [...unpublished].filter((questionId) => !titles.has(questionId));

  return (
    <div className="qcms-acard__draft" data-testid="qcms-acard-draft">
      {diff === undefined ? null : <Outline diff={diff} proposed={proposed} library={library} />}

      <div
        className="qcms-acard__issues"
        data-clean={String(rest.length === 0)}
        data-testid="qcms-acard-issues"
        id={`${id}-issues`}
      >
        {draft.issues.length === 0 ? (
          <p className="qcms-acard__label">{t("forms.assist.validationClean")}</p>
        ) : (
          <>
            {grouped.length === 0 ? null : (
              <p data-testid="qcms-acard-new-questions">
                <span className="qcms-acard__label">{t("forms.assist.beforePublish")}</span>{" "}
                {tPlural(
                  "forms.assist.newQuestionsGroup.one",
                  "forms.assist.newQuestionsGroup.other",
                  unpublished.size,
                )}
                {alreadyHeld.length === 0 ? null : (
                  <span className="qcms-acard__outline-body">
                    {" "}
                    {alreadyHeld
                      .map((questionId) => questionName(questionId, library))
                      .join(" \u00b7 ")}
                  </span>
                )}
              </p>
            )}
            {rest.length === 0 ? null : (
              <p className="qcms-acard__label">
                {tPlural("forms.validation.countOne", "forms.validation.count", rest.length)}
              </p>
            )}
            {rest.length === 0 ? null : (
              <ul className="qcms-acard__advisory">
                {rest.map((issue, index) => (
                  <li key={`${issue.code}:${String(index)}`}>
                    <DraftIssue
                      issue={issue}
                      current={current}
                      pendingPins={pendingPins}
                      createdBy={createdBy}
                      titles={titles}
                    />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      {draft.warnings.length === 0 ? null : (
        <div data-testid="qcms-acard-warnings" id={`${id}-warnings`}>
          <h3 className="qcms-acard__subhead">{t("forms.warning.heading")}</h3>
          <p className="qcms-acard__label">
            {tPlural("forms.warning.countOne", "forms.warning.count", draft.warnings.length)}
          </p>
          <ul className="qcms-acard__advisory">
            {draft.warnings.map((warning, index) => (
              <li key={`${warning.code}:${String(index)}`}>
                <DraftIssue
                  issue={warning}
                  current={current}
                  pendingPins={pendingPins}
                  createdBy={createdBy}
                  titles={titles}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* A proposed question is named by the label the operator is about to confirm, not by its id. */
function newQuestionTitles(newQuestions: readonly unknown[]): ReadonlyMap<string, string> {
  const titles = new Map<string, string>();
  for (const entry of newQuestions) {
    if (typeof entry !== "object" || entry === null) continue;
    const fields = entry as Record<string, unknown>;
    const questionId = fields["questionId"];
    const label = displayText(fields["label"]);
    if (typeof questionId === "string" && label !== undefined) titles.set(questionId, label);
  }
  return titles;
}

function DraftIssue({
  issue,
  current,
  pendingPins,
  createdBy,
  titles,
}: {
  readonly issue: FormIssue;
  readonly current: DraftForm | undefined;
  readonly pendingPins: ReadonlySet<string>;
  readonly createdBy: ReadonlyMap<string, number>;
  readonly titles: ReadonlyMap<string, string>;
}) {
  const questionId = issue.path?.question;
  if (questionId !== undefined && isPendingNewQuestionPin(issue, pendingPins)) {
    const step = createdBy.get(questionId);
    const question = titles.get(questionId) ?? questionId;
    return (
      <span data-issue-code={issue.code} data-new-question={questionId}>
        {step === undefined
          ? t("forms.assist.newQuestionPending", { question })
          : t("forms.assist.newQuestionFromStep", { question, step: step + 1 })}
      </span>
    );
  }
  // Off the builder there is no draft to anchor to, but the kernel's own text names ids: the
  // catalogue sentence is what the reader gets, as in the builder's own panel.
  if (current === undefined)
    return <span data-issue-code={issue.code}>{messageForIssue(issue)}</span>;
  return <IssueEntry issue={issue} draft={current} />;
}

/* The library the builder read, with the questions this plan adds: both are named by label. */
function knownQuestions(
  library: ReadState<readonly PinnableQuestion[]> | undefined,
  newQuestions: readonly unknown[],
): ReadState<readonly PinnableQuestion[]> {
  const added: PinnableQuestion[] = [];
  for (const entry of newQuestions) {
    if (typeof entry !== "object" || entry === null) continue;
    const definition = entry as QuestionDefinitionView;
    if (typeof definition.questionId !== "string") continue;
    added.push({
      questionId: definition.questionId,
      slug: "",
      label: definition.label,
      type: definition.type,
      versions: [{ version: 1, status: "draft", definition }],
    });
  }
  if (library?.ok !== true && added.length === 0) return { ok: false };
  const taken = new Set(added.map((question) => question.questionId));
  const read = library?.ok === true ? library.data : [];
  return {
    ok: true,
    data: [...read.filter((question) => !taken.has(question.questionId)), ...added],
  };
}

const UNPUBLISHED_PIN = "UNPUBLISHED_QUESTION_PIN";

function questionName(questionId: string, library: ReadState<readonly PinnableQuestion[]>): string {
  if (!library.ok) return t("forms.step.labelUnknown");
  const found = library.data.find((question) => question.questionId === questionId);
  return textOf(found?.label ?? undefined) || t("forms.step.labelMissing");
}

function questionNames(
  step: DraftStep,
  library: ReadState<readonly PinnableQuestion[]>,
): readonly string[] {
  const name = (questionId: string): string => questionName(questionId, library);
  return step.items.map((item) =>
    isDraftGroup(item)
      ? t("forms.assist.diffGroup", {
          group: textOf(item.label),
          questions: item.items.map((pin) => name(pin.questionId)).join(", "),
        })
      : name(item.questionId),
  );
}

/* The draft is read as the form it leaves: each step that is new or different with the questions
   it asks, then each rule as its sentence. A question is not listed a second time on its own; it
   is named under its step, and a new one has a step of this plan to itself. */
function Outline({
  diff,
  proposed,
  library,
}: {
  readonly diff: readonly DiffEntry[];
  readonly proposed: DraftForm | undefined;
  readonly library: ReadState<readonly PinnableQuestion[]>;
}) {
  const steps = diff.filter((entry) => entry.kind === "step");
  const rules = diff.filter((entry) => entry.kind === "rule");
  if (steps.length === 0 && rules.length === 0) {
    return (
      <ul className="qcms-acard__diff" data-testid="qcms-acard-diff">
        <li>{t("forms.assist.diffEmpty")}</li>
      </ul>
    );
  }
  return (
    <ul className="qcms-acard__diff" data-testid="qcms-acard-diff">
      {steps.map((entry) => {
        const step = proposed?.steps.find((candidate) => candidate.stepId === entry.id);
        const names = step === undefined ? [] : questionNames(step, library);
        return (
          <li key={`step:${entry.id}`} className="qcms-acard__outline">
            <span className="qcms-acard__outline-head">
              <span className="qcms-acard__label">{entry.label}</span>
              <ChangeTag entry={entry} />
            </span>
            <span className="qcms-acard__outline-body">
              {names.length === 0 ? t("forms.assist.diffStepEmpty") : names.join(" \u00b7 ")}
            </span>
          </li>
        );
      })}
      {rules.map((entry) => {
        const rule = proposed?.rules.find((candidate) => candidate.ruleId === entry.id);
        return (
          <li key={`rule:${entry.id}`} className="qcms-acard__outline">
            <span className="qcms-acard__outline-head">
              <span className="qcms-acard__label">{t("forms.assist.kind.rule")}</span>
              <ChangeTag entry={entry} />
            </span>
            <span className="qcms-acard__outline-body">
              {rule === undefined || proposed === undefined
                ? entry.label
                : sentenceText(ruleSentence(rule, library, proposed))}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function ChangeTag({ entry }: { readonly entry: DiffEntry }) {
  return (
    <span className="qcms-tag qcms-tag--muted">
      {t(entry.change === "added" ? "forms.assist.outline.added" : "forms.assist.outline.changed")}
    </span>
  );
}
