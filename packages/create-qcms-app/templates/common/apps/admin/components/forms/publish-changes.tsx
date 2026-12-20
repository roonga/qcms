import { changesSincePublish, type PublishChange } from "@/lib/forms/assist-diff";
import type { DraftForm } from "@/lib/forms/types";
import { t, type MessageKey } from "@/lib/i18n/en";
import type { AgentChange, AgentChanges } from "@/lib/server/forms";

type PublishStep = Pick<AgentChange, "kind" | "revision" | "touched">;

/** The wizard's read of the draft since the last publish, or why it could not be read. */
export type PublishChangesRead =
  | {
      readonly status: "read";
      readonly base: DraftForm | null;
      readonly draft: DraftForm | null;
      readonly steps: readonly PublishStep[];
    }
  | { readonly status: "unread" };

/**
 * What the wizard shows: the read when entered from the builder or when the draft carries agent changes,
 * and the "could not be read" note whenever the read failed, since a failed read cannot say there are none.
 */
export function publishChangesFor(
  read: { readonly ok: true; readonly data: AgentChanges } | { readonly ok: false },
  toBuilder: boolean,
): PublishChangesRead | undefined {
  if (!read.ok) return { status: "unread" };
  if (!toBuilder && !read.data.agentAssisted) return undefined;
  return {
    status: "read",
    base: read.data.base,
    draft: read.data.draft,
    steps: read.data.changes,
  };
}

/** Whether a read draft matches the last publish exactly, so freezing it would repeat that version. */
export function draftMatchesLastPublish(read: PublishChangesRead | undefined): boolean {
  return (
    read?.status === "read" &&
    read.base !== null &&
    read.draft !== null &&
    changesSincePublish(read.base, read.draft).length === 0
  );
}

const CHANGE_LABELS: Readonly<Record<PublishChange["change"], MessageKey>> = {
  added: "forms.publish.changes.added",
  changed: "forms.publish.changes.changed",
  removed: "forms.publish.changes.removed",
};

const KIND_LABELS: Readonly<Record<PublishChange["kind"], MessageKey>> = {
  title: "forms.publish.changes.kind.title",
  step: "forms.publish.changes.kind.step",
  question: "forms.publish.changes.kind.question",
  rule: "forms.publish.changes.kind.rule",
};

const STEP_LABELS: Readonly<Record<string, MessageKey>> = {
  "draft.question": "forms.publish.changes.step.draft.question",
  "draft.step": "forms.publish.changes.step.draft.step",
  "draft.rule": "forms.publish.changes.step.draft.rule",
  "draft.copy": "forms.publish.changes.step.draft.copy",
  "draft.appearance": "forms.publish.changes.step.draft.appearance",
  "draft.undo": "forms.publish.changes.step.draft.undo",
  "form.saveDraft": "forms.publish.changes.step.form.saveDraft",
  "apply-draft": "forms.publish.changes.step.apply-draft",
  "apply-draft.adopted": "forms.publish.changes.step.apply-draft.adopted",
};

function stepLabel(kind: string): string {
  return t(STEP_LABELS[kind] ?? "forms.publish.changes.step.other");
}

function changeKey(change: Pick<PublishChange, "kind" | "id">): string {
  return `${change.kind}:${change.id}`;
}

/** The comparison rows to mark, and the steps that mark none of the rows shown. */
export function assistantMarks(
  steps: readonly PublishStep[],
  rows: readonly Pick<PublishChange, "kind" | "id">[],
): {
  readonly marked: ReadonlySet<string>;
  readonly unmarked: readonly PublishStep[];
} {
  const shown = new Set(rows.map((row) => changeKey(row)));
  const keysOf = (step: PublishStep) =>
    (step.touched ?? []).map((element) => changeKey(element)).filter((key) => shown.has(key));
  return {
    marked: new Set(steps.flatMap(keysOf)),
    unmarked: steps.filter((step) => keysOf(step).length === 0),
  };
}

/**
 * Every change since the last publish, by anyone, with the rows the assistant touched marked:
 * the audit rows say what the assistant did and which elements it touched, never what it wrote.
 */
export function PublishChanges({ read }: { readonly read: PublishChangesRead }) {
  if (read.status === "unread") {
    return (
      <p className="text-sm text-(--color-text-muted)" data-testid="qcms-publish-changes">
        {t("forms.publish.changes.unread")}
      </p>
    );
  }
  const changes = read.draft === null ? [] : changesSincePublish(read.base, read.draft);
  const { marked, unmarked } = assistantMarks(read.steps, changes);
  const anyMarked = marked.size > 0;
  return (
    <section
      className="flex flex-col gap-2"
      aria-labelledby="qcms-publish-changes-heading"
      data-testid="qcms-publish-changes"
    >
      <h3 id="qcms-publish-changes-heading" className="text-sm font-semibold">
        {t("forms.publish.changes.heading")}
      </h3>
      {changes.length === 0 ? (
        <p className="text-sm">{t("forms.publish.changes.none")}</p>
      ) : (
        <>
          {anyMarked && (
            <p className="text-sm text-(--color-text-muted)">
              {t("forms.publish.changes.markNote")}
            </p>
          )}
          <ul className="flex flex-col gap-1 text-sm" data-testid="qcms-publish-change-list">
            {changes.map((change) => {
              const assistant = marked.has(changeKey(change));
              return (
                <li
                  key={`${change.kind}:${change.change}:${change.id}`}
                  className="flex min-h-5.5 flex-wrap items-center gap-x-2 gap-y-1"
                  data-change={change.change}
                  data-assistant={assistant ? "true" : undefined}
                >
                  <span>
                    {`${t(CHANGE_LABELS[change.change])}: ${t(KIND_LABELS[change.kind])} ${change.label}`}
                  </span>
                  {assistant && <span className="sr-only">, </span>}
                  {assistant && (
                    <span
                      className="qcms-tag qcms-tag--agent-assisted"
                      data-testid="qcms-publish-assistant-mark"
                    >
                      {t("forms.publish.changes.mark")}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {unmarked.length > 0 && (
        <>
          <h3 className="text-sm font-semibold">{t("forms.publish.changes.assistant")}</h3>
          <p className="text-sm text-(--color-text-muted)">
            {t("forms.publish.changes.assistantNote")}
          </p>
          <ol className="flex flex-col gap-1 text-sm" data-testid="qcms-publish-assistant-steps">
            {unmarked.map((step, index) => (
              <li
                key={`${step.kind}:${String(index)}`}
                className="flex min-h-5.5 items-center"
                data-kind={step.kind}
              >
                {step.revision === null
                  ? stepLabel(step.kind)
                  : t("forms.publish.changes.atRevision", {
                      kind: stepLabel(step.kind),
                      revision: String(step.revision),
                    })}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
