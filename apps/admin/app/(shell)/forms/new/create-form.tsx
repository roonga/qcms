"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { HelpTip } from "@/components/help-tip";
import { Alert, Button, TextField } from "@/components/kit";
import { IDLE_CREATE_FORM, type CreateFormState } from "@/lib/forms/builder-state";
import { formIdFromSlug } from "@/lib/forms/draft";
import {
  languageNameOf,
  newFormFieldOf,
  shortNameEdited,
  startShortName,
  titleChanged,
  type NewFormField,
  type ShortNameState,
} from "@/lib/forms/new-form";
import { useIsHydrated } from "@/lib/hydrated";
import { t } from "@/lib/i18n";

const DEFAULT_LANGUAGE = "en";

function fieldMessage(state: CreateFormState): string {
  if (state.code === "INVALID_FORM_ID") return t("forms.create.slugInvalid");
  return state.message ?? t("forms.error.unknownCreate");
}

/* A refusal the server returned is marked in the ARIA encoding alone, so it cannot block the
   corrected submit, and it holds only while the field still carries the refused value. */
function errorProps(
  state: CreateFormState,
  field: NewFormField,
  value: string,
): { isInvalid?: boolean; errorMessage?: string; validationBehavior?: "aria" } {
  if (state.status !== "error" || newFormFieldOf(state.code) !== field) return {};
  const refused = field === "slug" ? state.submitted?.slug : state.submitted?.defaultLocale;
  if (refused !== value) return {};
  return { isInvalid: true, errorMessage: fieldMessage(state), validationBehavior: "aria" };
}

export function CreateForm({
  action,
}: {
  readonly action: (state: CreateFormState, formData: FormData) => Promise<CreateFormState>;
}) {
  const [state, formAction, isPending] = useActionState(action, IDLE_CREATE_FORM);
  // Disable submit until hydration: an earlier native Server Action POST carries Origin: null and Next
  // refuses it.
  const isHydrated = useIsHydrated();
  const form = useRef<HTMLFormElement>(null);
  const [title, setTitle] = useState(state.submitted?.title ?? "");
  const [shortName, setShortName] = useState<ShortNameState>(() =>
    startShortName(state.submitted?.title ?? "", state.submitted?.slug),
  );
  const [language, setLanguage] = useState(state.submitted?.defaultLocale ?? DEFAULT_LANGUAGE);
  // A pre-hydration rejected POST can change the initial prop after state initialization; restore that
  // submission during render.
  const [seenState, setSeenState] = useState(state);
  if (seenState !== state) {
    setSeenState(state);
    if (state.submitted !== undefined) {
      setTitle(state.submitted.title);
      setShortName(startShortName(state.submitted.title, state.submitted.slug));
      setLanguage(state.submitted.defaultLocale);
    }
  }

  // A refused field takes focus, so its message is the next thing read.
  useEffect(() => {
    const field = state.status === "error" ? newFormFieldOf(state.code) : undefined;
    if (field === undefined) return;
    form.current?.querySelector<HTMLInputElement>(`input[name="${field}"]`)?.focus();
  }, [state]);

  const formId = formIdFromSlug(shortName.value);
  const languageName = languageNameOf(language.trim());
  const formError = state.status === "error" && newFormFieldOf(state.code) === undefined;

  return (
    <form
      ref={form}
      action={formAction}
      className="qcms-new-form__fields"
      // Cancel reset in capture before react-aria's target listener puts back the mount-time values.
      onResetCapture={(event) => {
        event.preventDefault();
      }}
    >
      {formError && (
        <Alert variant="error">{state.message ?? t("forms.error.unknownCreate")}</Alert>
      )}

      <TextField
        name="title"
        label={t("forms.create.formTitle")}
        description={t("forms.create.titleHint")}
        value={title}
        onChange={(next) => {
          setTitle(next);
          setShortName((current) => titleChanged(current, next));
        }}
      />

      <div className="qcms-new-form__short">
        <TextField
          name="slug"
          label={t("forms.create.slug")}
          description={t("forms.create.slugHint")}
          value={shortName.value}
          isRequired
          onChange={(next) => {
            setShortName(shortNameEdited(next));
          }}
          {...errorProps(state, "slug", shortName.value)}
        />
        <p className="qcms-new-form__id" data-testid="qcms-new-form-id">
          <span className="qcms-new-form__id-label">
            {t("forms.create.id")}
            <HelpTip label={t("forms.create.id")}>{t("forms.create.idNote")}</HelpTip>
          </span>
          {formId === "" ? (
            <span>{t("forms.create.idPending")}</span>
          ) : (
            <code className="qcms-new-form__id-value">{formId}</code>
          )}
        </p>
      </div>

      <TextField
        name="defaultLocale"
        label={t("forms.create.locale")}
        description={
          languageName === undefined
            ? t("forms.create.localeHint")
            : t("forms.create.localeNamed", { language: languageName })
        }
        value={language}
        isRequired
        onChange={setLanguage}
        {...errorProps(state, "defaultLocale", language)}
      />

      <div>
        <Button type="submit" variant="primary" size="md" isDisabled={isPending || !isHydrated}>
          {isPending ? t("forms.create.submitting") : t("forms.create.submit")}
        </Button>
      </div>
    </form>
  );
}
