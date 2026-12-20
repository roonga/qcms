"use client";

import { useState } from "react";

import { Button, Dialog } from "@/components/kit";
import { ManualSaveNote } from "@/components/save-model";
import { t } from "@/lib/i18n/en";
import { QUESTION_FORM_ID, useQuestionSave } from "@/lib/questions/editor-bridge";
import { PUBLISH_ON_CREATE } from "@/lib/questions/editor-state";

function submitEditor(publish: boolean): void {
  // HTMLFormElement narrows the getElementById result to the interface that owns requestSubmit.
  const form = document.getElementById(QUESTION_FORM_ID);
  if (!(form instanceof HTMLFormElement)) return;
  const flag = form.elements.namedItem(PUBLISH_ON_CREATE);
  if (flag instanceof HTMLInputElement) flag.value = publish ? "1" : "";
  form.requestSubmit();
}

export function QuestionSave({ mode }: { readonly mode: "create" | "edit" }) {
  const save = useQuestionSave();
  const [publishing, setPublishing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  if (save === undefined) return null;
  const publishTitle = t("questions.create.publishTitle");
  const keys =
    mode === "create"
      ? (["questions.create.submit", "questions.create.submitting"] as const)
      : (["questions.editor.save", "questions.editor.saving"] as const);
  const label = t(keys[save.isPending && !publishing ? 1 : 0]);

  return (
    <>
      <ManualSaveNote
        messageKey={
          mode === "create" ? "questions.create.manualModel" : "questions.editor.manualModel"
        }
      />
      {/* Disable until hydration: earlier Server Action posts carry Origin: null under no-referrer and Next
   refuses them. */}
      <Button
        type="button"
        variant="primary"
        size="md"
        isDisabled={save.isPending}
        onPress={() => {
          setPublishing(false);
          submitEditor(false);
        }}
      >
        {label}
      </Button>
      {mode === "create" && (
        <div className="qcms-question-head__lifecycle">
          <Button
            type="button"
            variant="secondary"
            size="md"
            isDisabled={save.isPending}
            onPress={() => {
              setConfirming(true);
            }}
          >
            {t(
              save.isPending && publishing
                ? "questions.create.publishing"
                : "questions.create.publish",
            )}
          </Button>
        </div>
      )}
      {confirming && (
        <Dialog
          isOpen
          role="alertdialog"
          title={publishTitle}
          description={t("questions.create.publishBody")}
          onOpenChange={(isOpen) => {
            if (!isOpen) setConfirming(false);
          }}
        >
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="md"
              onPress={() => {
                setConfirming(false);
                setPublishing(true);
                submitEditor(true);
              }}
            >
              {t("questions.create.publishConfirm")}
            </Button>
            <Button
              variant="ghost"
              size="md"
              onPress={() => {
                setConfirming(false);
              }}
            >
              {t("questions.action.cancel")}
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
