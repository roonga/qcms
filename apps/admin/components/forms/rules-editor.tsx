"use client";

import { useEffect, useRef, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { Button, Dialog } from "@/components/kit";
import type { PreviewConditionState } from "@/lib/forms/builder-state";
import { newRule, removeRule, stepPins, upsertRule } from "@/lib/forms/draft";
import { NEW_RULE_HASH, ruleAnchorId } from "@/lib/forms/issues";
import { ruleSentence, sentenceText } from "@/lib/forms/rule-sentence";
import type { DraftForm, DraftRule, FormIssue, PinnableQuestion } from "@/lib/forms/types";
import { t } from "@/lib/i18n/en";
import { sectionHeadingId } from "@/lib/page-headings";
import type { ReadState } from "@/lib/read-state";

import { RuleTestBenchPanel } from "./rule-test-bench";
import { RuleWizard } from "./rule-wizard";
import { RulesTable } from "./rules-table";

export function RulesEditor({
  draft,
  library,
  issues,
  previewCondition,
  onChange,
}: {
  readonly draft: DraftForm;
  readonly library: ReadState<readonly PinnableQuestion[]>;
  readonly issues: readonly FormIssue[];
  readonly previewCondition: (input: {
    draft: DraftForm;
    ruleId: string;
    answers: Record<string, unknown>;
    instances: Record<string, readonly string[]>;
  }) => Promise<PreviewConditionState>;
  readonly onChange: (next: DraftForm) => void;
}) {
  const firstPinned = draft.steps.flatMap((step) => stepPins(step))[0]?.questionId;
  const [edited, setEdited] = useState<DraftRule | undefined>(undefined);
  const [removing, setRemoving] = useState<DraftRule | undefined>(undefined);
  // After a removal, focus moves to the next row, or the previous one, or Add when none remain.
  const [focusAfter, setFocusAfter] = useState<string | null | undefined>(undefined);
  const addRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (focusAfter === undefined) return;
    const target =
      focusAfter === null
        ? addRef.current?.querySelector("button")
        : document.getElementById(ruleAnchorId(focusAfter));
    target?.focus();
    setFocusAfter(undefined);
  }, [focusAfter]);

  const confirmRemove = (rule: DraftRule): void => {
    const at = draft.rules.findIndex((candidate) => candidate.ruleId === rule.ruleId);
    const next = draft.rules[at + 1] ?? draft.rules[at - 1];
    onChange(removeRule(draft, rule.ruleId));
    setRemoving(undefined);
    setFocusAfter(next?.ruleId ?? null);
  };

  const startAdding = (): void => {
    if (firstPinned !== undefined) setEdited(newRule(draft, firstPinned));
  };

  useEffect(() => {
    if (window.location.hash !== NEW_RULE_HASH) return;
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    startAdding();
  }, []);

  return (
    <section aria-labelledby={sectionHeadingId("rules")} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-end gap-2" ref={addRef}>
        <Button
          variant="secondary"
          size="md"
          isDisabled={firstPinned === undefined}
          onPress={startAdding}
        >
          {t("forms.rules.add")}
        </Button>
      </div>

      {firstPinned === undefined && (
        <p className="text-sm text-(--color-text-muted)">{t("forms.rules.needPin")}</p>
      )}

      {draft.rules.length === 0 ? (
        <EmptyState
          heading={t("forms.rules.emptyTitle")}
          body={t("forms.rules.emptyBody")}
          testId="qcms-rules-empty"
        />
      ) : (
        <RulesTable
          draft={draft}
          library={library}
          issues={issues}
          onEdit={(ruleId) => {
            setEdited(draft.rules.find((rule) => rule.ruleId === ruleId));
          }}
          onRemove={(ruleId) => {
            setRemoving(draft.rules.find((rule) => rule.ruleId === ruleId));
          }}
        />
      )}

      <RuleTestBenchPanel
        draft={draft}
        rules={draft.rules}
        library={library}
        previewCondition={previewCondition}
      />

      {removing !== undefined && (
        <Dialog
          isOpen
          role="alertdialog"
          title={t("forms.rules.confirmRemoveTitle", {
            rule: sentenceText(ruleSentence(removing, library, draft)),
          })}
          description={t("forms.rules.confirmRemoveBody")}
          onOpenChange={(isOpen: boolean) => {
            if (!isOpen) setRemoving(undefined);
          }}
        >
          <div className="flex flex-wrap gap-2">
            <Button
              variant="danger"
              size="md"
              onPress={() => {
                confirmRemove(removing);
              }}
            >
              {t("forms.rules.confirmRemove")}
            </Button>
            <Button
              variant="ghost"
              size="md"
              onPress={() => {
                setRemoving(undefined);
              }}
            >
              {t("forms.action.cancel")}
            </Button>
          </div>
        </Dialog>
      )}

      {/* Key the dialog by rule so React cannot carry the previous rule's unsaved edits into the next one. */}
      {edited !== undefined && (
        <RuleWizard
          key={edited.ruleId}
          draft={draft}
          rule={edited}
          library={library}
          issues={issues}
          previewCondition={previewCondition}
          onSave={(next) => {
            onChange(upsertRule(draft, next));
            setEdited(undefined);
          }}
          onCancel={() => {
            setEdited(undefined);
          }}
        />
      )}
    </section>
  );
}
