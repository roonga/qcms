"use client";

import { HelpTip } from "@/components/help-tip";
import { TextField } from "@/components/kit";
import { t } from "@/lib/i18n/en";
import {
  authoredMessageKeys,
  defaultMessageFor,
  isConsent,
  localizedDraft,
  messageLabelFor,
  textOf,
  withMessage,
} from "@/lib/questions/definition";
import { fieldErrorProps } from "@/lib/questions/errors";
import type {
  DefinitionIssue,
  LocalizedText,
  QuestionDefinitionView,
  ValidationMessagesView,
} from "@/lib/questions/types";

/* Derive message fields and wire cleanup from the same keys so removed constraints cannot retain orphan
   messages. */
export function MessagesEditor({
  definition,
  issues,
  isFrozen,
  onChange,
}: {
  readonly definition: QuestionDefinitionView;
  readonly issues: ReadonlyMap<string, DefinitionIssue[]>;
  readonly isFrozen: boolean;
  // An updater, not a value, for the reason the constraints panel takes one.
  readonly onChange: (update: (previous: ValidationMessagesView) => ValidationMessagesView) => void;
}) {
  const keys = authoredMessageKeys(definition);
  const messages = definition.messages ?? {};

  if (keys.length === 0) return null;

  return (
    <fieldset className="qcms-fieldset">
      <legend className="qcms-fieldset__legend">
        {t("questions.editor.messages")} <HelpTip>{t("questions.message.note")}</HelpTip>
      </legend>
      <div className="flex flex-col gap-4">
        {keys.map((key) => (
          <TextField
            key={key}
            label={messageLabelFor(key, definition)}
            placeholder={defaultMessageFor(key, definition)}
            value={textOf(messages[key])}
            isDisabled={isFrozen}
            {...fieldErrorProps(issues, `messages.${key}`)}
            onChange={(next) => {
              onChange((previous) => withMessage(previous, key, next));
            }}
          />
        ))}
      </div>
    </fieldset>
  );
}

/* A consent question has one checkbox, so it has one label and the negative field is not
   rendered: the kernel refuses a noLabel beside it outright (ADR-36). */
export function BooleanLabelsEditor({
  definition,
  issues,
  isFrozen,
  onChange,
}: {
  readonly definition: QuestionDefinitionView;
  readonly issues: ReadonlyMap<string, DefinitionIssue[]>;
  readonly isFrozen: boolean;
  readonly onChange: (fields: {
    readonly yesLabel?: LocalizedText | undefined;
    readonly noLabel?: LocalizedText | undefined;
  }) => void;
}) {
  const consent = isConsent(definition);
  return (
    <fieldset className="qcms-fieldset">
      <legend className="qcms-fieldset__legend">
        {t(consent ? "questions.editor.consentLabel" : "questions.editor.booleanLabels")}{" "}
        <HelpTip>
          {t(consent ? "questions.consentLabel.note" : "questions.booleanLabel.note")}
        </HelpTip>
      </legend>
      <div className="qcms-constraints">
        <TextField
          label={t(consent ? "questions.consentLabel.yes" : "questions.booleanLabel.yes")}
          placeholder={consent ? "" : t("questions.booleanLabel.defaultYes")}
          value={textOf(definition.yesLabel)}
          isRequired={consent}
          isDisabled={isFrozen}
          {...fieldErrorProps(issues, "yesLabel")}
          onChange={(next) => {
            onChange({ yesLabel: localizedDraft(next) });
          }}
        />
        {!consent && (
          <TextField
            label={t("questions.booleanLabel.no")}
            placeholder={t("questions.booleanLabel.defaultNo")}
            value={textOf(definition.noLabel)}
            isDisabled={isFrozen}
            {...fieldErrorProps(issues, "noLabel")}
            onChange={(next) => {
              onChange({ noLabel: localizedDraft(next) });
            }}
          />
        )}
      </div>
    </fieldset>
  );
}
