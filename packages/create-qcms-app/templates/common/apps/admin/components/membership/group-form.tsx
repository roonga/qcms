"use client";

import { useId, useState, type ReactNode, type SubmitEvent } from "react";

import { HelpTip } from "@/components/help-tip";
import { Alert, Button, Checkbox, TextField } from "@/components/kit";
import { useAppLocale } from "@/components/locale-context";
import { t, type MessageKey } from "@/lib/i18n/en";
import {
  needsEnvironments,
  roleDescription,
  roleName,
  toggleOne,
  type GroupRole,
} from "@/lib/membership/access-group-form";
import {
  draftProblem,
  groupChange,
  groupGains,
  groupPayload,
  holdsForApproval,
  type DraftProblem,
  type GroupDraft,
  type GroupPayload,
} from "@/lib/membership/group-edit";
import { groupPreviewLines } from "@/lib/membership/group-preview";
import type { AccessGroup } from "@/lib/membership/types";

import { EnvironmentSelect } from "./environment-select";

const FORM_ROLES: readonly GroupRole[] = ["forms.viewer", "forms.editor", "forms.publisher"];
const RESPONSE_ROLES: readonly GroupRole[] = ["responses.viewer", "responses.eraser"];

const PROBLEMS: Readonly<Record<DraftProblem, MessageKey>> = {
  name: "membership.groups.needsName",
  roles: "membership.groups.needsRole",
  environments: "membership.groups.needsEnvironment",
};

/** What a caller lays out: the fields, the heading-row actions, and the submit both share. */
export interface GroupFormParts {
  readonly fields: ReactNode;
  readonly actions: ReactNode;
  readonly onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
}

/**
 * A group's name, roles and one environment set; the set is offered only where a role reads it.
 * The caller places the parts, so Create group or Save group and Cancel sit in its heading row.
 */
export function GroupForm({
  initial,
  before,
  environments,
  viewerInGroup,
  requireSecondApprover,
  submitLabel,
  pending,
  error,
  onSubmit,
  onCancel,
  children,
}: {
  readonly initial: GroupDraft;
  /** The group as it stands, when this edits one. */
  readonly before?: AccessGroup | undefined;
  readonly environments: readonly string[];
  readonly viewerInGroup: boolean;
  readonly requireSecondApprover: boolean;
  readonly submitLabel: string;
  readonly pending: boolean;
  readonly error?: string | undefined;
  readonly onSubmit: (payload: GroupPayload) => void;
  readonly onCancel?: () => void;
  readonly children: (parts: GroupFormParts) => ReactNode;
}) {
  const [draft, setDraft] = useState<GroupDraft>(initial);
  const [tried, setTried] = useState(false);
  const eraseHelpId = useId();
  const locale = useAppLocale();

  const payload = groupPayload(draft, environments);
  const problem = draftProblem(payload);
  const wantsEnvironments = needsEnvironments(payload.roles);
  const held = holdsForApproval({
    requireSecondApprover,
    actorInGroup: viewerInGroup,
    before,
    after: payload,
  });
  const preview =
    problem === undefined
      ? groupPreviewLines({
          delta:
            before === undefined
              ? groupGains(payload, environments)
              : groupChange(before, payload, environments),
          people: before?.holders.length ?? 0,
          editing: before !== undefined,
          locale,
        })
      : [];

  let submit = submitLabel;
  if (held) submit = t("access.preview.requestApproval");
  if (pending) submit = t("access.confirm.working");

  function roleBox(role: GroupRole) {
    const description = roleDescription(role);
    const danger = role === "responses.eraser";
    return (
      <div key={role} className="flex min-w-0 flex-col">
        <div
          className={danger ? "qcms-group-role qcms-group-role--danger" : "qcms-group-role"}
          {...(danger
            ? {
                role: "group",
                "aria-label": roleName(role),
                "aria-describedby": eraseHelpId,
                "data-role-danger": "",
              }
            : {})}
        >
          <Checkbox
            label={roleName(role)}
            isSelected={draft.roles.includes(role)}
            isDisabled={pending}
            onChange={(on: boolean) => {
              setDraft((current) => ({ ...current, roles: toggleOne(current.roles, role, on) }));
            }}
          />
          {description !== undefined && (
            <HelpTip label={roleName(role)} {...(danger ? { id: eraseHelpId } : {})}>
              {description}
            </HelpTip>
          )}
        </div>
      </div>
    );
  }

  const actions = (
    <>
      {onCancel !== undefined && (
        <Button variant="ghost" size="md" isDisabled={pending} onPress={onCancel}>
          {t("access.confirm.cancel")}
        </Button>
      )}
      <Button type="submit" size="md" isDisabled={pending}>
        {submit}
      </Button>
    </>
  );

  return children({
    actions,
    onSubmit: (event) => {
      event.preventDefault();
      setTried(true);
      if (problem === undefined) onSubmit(payload);
    },
    fields: (
      <div className="flex min-w-0 flex-col gap-4" data-testid="qcms-group-fields">
        <TextField
          label={t("membership.groups.createName")}
          value={draft.name}
          isDisabled={pending}
          maxLength={120}
          isInvalid={tried && problem === "name"}
          errorMessage={t("membership.groups.needsName")}
          onChange={(name) => {
            setDraft((current) => ({ ...current, name }));
          }}
        />

        <fieldset className="qcms-fieldset qcms-fieldset--boxed">
          <legend className="qcms-fieldset__legend">{t("membership.groups.formForms")}</legend>
          {FORM_ROLES.map(roleBox)}
        </fieldset>
        <fieldset className="qcms-fieldset qcms-fieldset--boxed">
          <legend className="qcms-fieldset__legend">{t("membership.groups.formResponses")}</legend>
          {RESPONSE_ROLES.map(roleBox)}
        </fieldset>

        {wantsEnvironments && (
          <fieldset
            className="qcms-group-field"
            disabled={pending}
            data-testid="qcms-group-environments"
          >
            {/* A control in the first legend is exempt from the fieldset's disabled state, so help
                on a field that is busy still explains it. */}
            <legend className="qcms-group-label">
              {t("membership.groups.createEnvironments")}
              <HelpTip label={t("membership.groups.createEnvironments")}>
                {t("membership.groups.environmentsHelp")}
              </HelpTip>
            </legend>
            <EnvironmentSelect
              environments={environments}
              chosen={draft.environments}
              onChange={(next) => {
                setDraft((current) => ({ ...current, environments: next }));
              }}
            />
          </fieldset>
        )}
        {!wantsEnvironments && payload.roles.length > 0 && (
          <p className="text-sm text-(--color-text-muted)" data-testid="qcms-group-no-environments">
            {t("membership.groups.noEnvironmentPicker")}
          </p>
        )}

        {tried && problem !== undefined && problem !== "name" && (
          <p role="alert" className="text-sm text-(--color-danger-fg)">
            {t(PROBLEMS[problem])}
          </p>
        )}

        {preview.length > 0 && (
          <div className="qcms-group-preview" data-testid="qcms-group-preview">
            <span className="qcms-fieldset__legend">{t("membership.groups.previewHeading")}</span>
            {preview.map((line) => (
              <p key={line} className="text-sm">
                {line}
              </p>
            ))}
          </div>
        )}
        {held && (
          <div className="qcms-group-approval" data-testid="qcms-access-approval">
            <span className="qcms-fieldset__legend">{t("access.preview.needsApprover")}</span>
            <p className="text-sm">{t("membership.groups.selfApproval")}</p>
            <p className="text-xs">{t("membership.groups.selfApprovalNote")}</p>
          </div>
        )}

        {error !== undefined && <Alert variant="error">{error}</Alert>}
      </div>
    ),
  });
}
