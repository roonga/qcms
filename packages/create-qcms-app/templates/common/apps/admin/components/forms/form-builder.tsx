"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { Alert, Button, TextField } from "@/components/kit";
import { AmbientSaveStatus, AutosaveFlash } from "@/components/save-model";
import { UnsavedGuard } from "@/components/unsaved-guard";
import {
  recordDraftSaved,
  usePublishBuilderAssist,
  type AcceptOutcome,
} from "@/lib/agent/builder-assist-bridge";
import { AUTOSAVE_DEBOUNCE_MS, useDraftAutosave } from "@/lib/forms/autosave";
import type {
  SaveDraftState,
  SettingsState,
  StoredDraftState,
  ValidateDraftState,
} from "@/lib/forms/builder-state";
import {
  addGroup,
  addPinAt,
  addPinToGroup,
  addStep,
  blankDraft,
  findGroup,
  moveGroupWithinStep,
  movePin,
  movePinWithinGroup,
  movePinWithinStep,
  moveStep,
  removeGroup,
  removePin,
  removeStep,
  renameGroup,
  renameStep,
  setGroupCount,
  setGroupInstanceLabel,
  setGroupPresentation,
} from "@/lib/forms/draft";
import {
  formIssueCount,
  ruleAnchorId,
  rulesHref,
  stepAnchorId,
  stepIssueCounts,
} from "@/lib/forms/issues";
import { hasSettingsChange, settingsPatch } from "@/lib/forms/settings";
import {
  isDraftGroup,
  type DraftForm,
  type FormDetail,
  type FormIssue,
  type FormSettings,
  type PinnableQuestion,
} from "@/lib/forms/types";
import { t } from "@/lib/i18n/en";
import { textOf } from "@/lib/questions/definition";
import type { ReadState } from "@/lib/read-state";

import { AgentProvenanceTag } from "./agent-provenance-tag";
import { FormSettingsPanel } from "./form-settings-panel";
import { GroupPanel } from "./group-panel";
import { RulesLens } from "./rules-lens";
import { SaveNotices } from "./save-notices";
import { concurrentNoticeCookie } from "@/lib/builder-notice";

import { usePublishBuilderRail, type BuilderSelection } from "@/lib/forms/builder-bridge";
import { StepEditor } from "./step-editor";
import { ValidationPanel } from "./validation-panel";
import type { AgentAccept, AgentAdopt } from "@/lib/server/forms";

interface PendingAccept {
  readonly accept: AgentAccept;
  /** The last draft the server holds, which Undo restores. */
  readonly before: DraftForm;
  readonly settle: (outcome: AcceptOutcome) => void;
}

/** A refused accept the user still owes a decision about: its token, and the draft to restore. */
interface RefusedAccept {
  readonly token: string;
  readonly before: DraftForm;
}

function isAcceptRefusal(code: string | undefined): boolean {
  return code?.startsWith("AGENT_ACCEPT_") === true;
}

/** What a save refused while the choice stands answers with, so nothing of it reaches the server. */
function undecidedSave(): SaveDraftState {
  return {
    status: "error",
    issues: [],
    warnings: [],
    code: "AGENT_ACCEPT_UNDECIDED",
    message: t("agent.card.note.acceptUndecided"),
  };
}

function storedAsDraft(definition: unknown, formId: string): DraftForm | undefined {
  if (definition === null || typeof definition !== "object") return undefined;
  return { ...(definition as Record<string, unknown>), formId } as unknown as DraftForm;
}

/* The builder owns settings and draft state because changing panels unmounts their controls mid-debounce. */

export function FormBuilder({
  detail,
  library,
  storedIssues,
  formActions,
  formMeta,
  concurrentNoticeRead,
  saveDraft,
  validateDraft,
  updateSettings,
  readStoredDraft,
  assist,
}: {
  readonly detail: FormDetail;
  readonly library: ReadState<readonly PinnableQuestion[]>;
  /** The server's stored verdict, which badges the step navigator until this screen runs its own check. */
  readonly storedIssues?: readonly FormIssue[];
  /* Pass the server-rendered action node through props; the client builder cannot bind or import its server
     implementation. */
  readonly formActions: ReactNode;
  readonly formMeta: ReactNode;
  readonly concurrentNoticeRead: boolean;
  readonly saveDraft: (
    draft: DraftForm,
    accept?: AgentAccept,
    /* The builder saves no card step, so it never sends a proposal reference. */
    proposal?: undefined,
    adopt?: AgentAdopt,
  ) => Promise<SaveDraftState>;
  readonly validateDraft: (draft: DraftForm) => Promise<ValidateDraftState>;
  readonly updateSettings: (patch: {
    challengeRequired?: boolean;
    minSubmitMs?: number | null;
  }) => Promise<SettingsState>;
  /** Reads the draft the server holds, which an accept the builder cannot repeat is reloaded from. */
  readonly readStoredDraft?: () => Promise<StoredDraftState>;
  readonly assist?: { readonly endpoint: string; readonly canPropose?: boolean };
}) {
  const [draft, setDraft] = useState<DraftForm>(
    detail.draft ?? blankDraft(detail.formId, detail.defaultLocale),
  );
  const [storedSettings, setStoredSettings] = useState<FormSettings>(detail.settings);
  const [settings, setSettings] = useState<FormSettings>(detail.settings);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsError, setSettingsError] = useState<string | undefined>(undefined);
  const [selection, setSelection] = useState<BuilderSelection>({ kind: "form" });
  const [agentAssisted, setAgentAssisted] = useState(detail.draftAgentAssisted);
  const [draftUpdatedAt, setDraftUpdatedAt] = useState<string | undefined>(
    detail.draftUpdatedAt ?? undefined,
  );

  // Held until its save succeeds: a failed accept retries with its token and its questions, never as a plain
  // save that would land the assistant's draft with no audit row. A token the route refuses is dropped at
  // once, since it can never verify again.
  const pendingAccept = useRef<PendingAccept | undefined>(undefined);

  // A refusal other than a replay leaves the assistant's content on screen and saved nowhere, so the screen
  // stops saving and asks: Undo it, or keep it, recorded under the same token as the user's own edit.
  const [refusedAccept, setRefusedAccept] = useState<RefusedAccept | undefined>(undefined);
  const [keeping, setKeeping] = useState(false);
  const pendingAdopt = useRef<AgentAdopt | undefined>(undefined);

  // Raised at the refusal itself rather than through the render that follows it: an edit made while
  // the accept was in flight already has a debounce timer armed, and letting it fire would store the
  // assistant's content as a plain save with no record of where it came from.
  const saveHeld = useRef(false);

  const storedDraftReader = useRef(readStoredDraft);
  storedDraftReader.current = readStoredDraft;

  // No validation result is undefined, not an empty issue list; an initial value must not fabricate an
  // all-clear.
  const autosave = useDraftAutosave({
    draft,
    hold: refusedAccept !== undefined && !keeping,
    saveDraft: async (next) => {
      const adopt = pendingAdopt.current;
      if (adopt === undefined && saveHeld.current) return undecidedSave();
      const held = pendingAccept.current;
      const saved = await saveDraft(next, held?.accept, undefined, adopt);
      if (adopt !== undefined && pendingAdopt.current === adopt) {
        pendingAdopt.current = undefined;
        setKeeping(false);
        if (saved.status === "saved") {
          setRefusedAccept(undefined);
        } else if (saved.code === "AGENT_ADOPT_REPLAYED") {
          // The keep committed and only its response was lost, so the record stands and the server's
          // draft is the kept one. Leaving the choice up would offer an Undo over a recorded keep.
          setRefusedAccept(undefined);
          void reloadStoredDraft();
        } else {
          // A keep the server did not record stored nothing either, so the choice stands and the
          // save strip carries the reason.
          holdForDecision();
        }
      }
      if (held === undefined || pendingAccept.current !== held) return saved;
      held.settle(
        saved.status === "saved"
          ? { saved: true }
          : { saved: false, message: saved.message ?? t("agent.card.note.unreachable") },
      );
      if (saved.status === "saved") {
        pendingAccept.current = undefined;
      } else if (isAcceptRefusal(saved.code)) {
        // A refused token can never verify as an accept again, so it is dropped here and kept only as the
        // proof that would record a keep.
        pendingAccept.current = undefined;
        // A replay means the accept committed and only its response was lost, so the server's draft is the
        // accepted one and the client's copy is behind it.
        if (saved.code === "AGENT_ACCEPT_REPLAYED") {
          void reloadStoredDraft();
        } else {
          holdForDecision();
          setRefusedAccept({ token: held.accept.token, before: held.before });
        }
      }
      return saved;
    },
    validateDraft,
    onSaved: (saved) => {
      recordDraftSaved(saved.updatedAt);
      if (saved.agentAssisted !== undefined) setAgentAssisted(saved.agentAssisted);
      if (saved.updatedAt !== undefined && saved.updatedAt !== "") {
        setDraftUpdatedAt(saved.updatedAt);
      }
    },
  });
  const { issues, warnings, status, lastSavedAt, saveError, paused } = autosave;

  // Hold revalidated action props in refs so a save-triggered refresh cannot rearm autosave forever.
  const settingsAction = useRef(updateSettings);
  settingsAction.current = updateSettings;

  const mutate = (next: DraftForm) => {
    // Nothing of the assistant's may be stored without a record, so the screen takes no edit until the
    // choice below is answered and Undo stays a clean restore.
    if (refusedAccept !== undefined || saveHeld.current) return;
    autosave.markDirty();
    setDraft(next);
  };

  function addGroupToStep(stepId: string, label: string) {
    const next = addGroup(draft, stepId, label);
    mutate(next);
    const added = next.steps.find((step) => step.stepId === stepId)?.items.at(-1);
    if (added !== undefined && isDraftGroup(added)) {
      setSelection({ kind: "group", stepId, groupId: added.groupId });
    }
  }

  // Compare against confirmed settings; after a save catches up, the empty patch must not schedule another
  // save.
  useEffect(() => {
    const patch = settingsPatch(storedSettings, settings);
    if (!hasSettingsChange(patch)) return undefined;
    setSettingsSaving(true);
    const timer = setTimeout(() => {
      void (async () => {
        const result = await settingsAction.current.call(null, patch);
        setSettingsSaving(false);
        if (result.status === "error") {
          // Leave confirmed settings unchanged on failure so the patch survives and displayed edits do not snap
          // back.
          setSettingsError(result.message);
          return;
        }
        setSettingsError(undefined);
        setStoredSettings(result.settings ?? { ...storedSettings, ...patch });
        autosave.markSavedAt(new Date().toISOString());
      })();
    }, AUTOSAVE_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [settings, storedSettings]);

  useEffect(() => {
    // Replace the legacy first-load address rather than keeping a history entry that never represented a
    // screen.
    const hash = window.location.hash;
    const rulePrefix = `#${ruleAnchorId("")}`;
    if (hash === "#rules") {
      window.location.replace(rulesHref(draft.formId));
      return;
    }
    if (hash.startsWith(rulePrefix)) {
      window.location.replace(`${rulesHref(draft.formId)}${hash}`);
      return;
    }

    const prefix = `#${stepAnchorId("")}`;
    if (!hash.startsWith(prefix)) return;
    const stepId = hash.slice(prefix.length);
    if (!draft.steps.some((step) => step.stepId === stepId)) return;
    setSelection({ kind: "step", stepId });
  }, []);

  const selectedStep =
    selection.kind === "step"
      ? draft.steps.find((step) => step.stepId === selection.stepId)
      : undefined;
  // A missing selected group renders no panel; silently falling back would show a different subject than
  // requested.
  const selectedGroup =
    selection.kind === "group" ? findGroup(draft, selection.groupId) : undefined;
  const selectedGroupStep =
    selectedGroup === undefined
      ? undefined
      : draft.steps.find((step) => step.stepId === selectedGroup.stepId);
  const counts = stepIssueCounts(issues ?? storedIssues ?? [], draft);
  const formCount = formIssueCount(issues ?? storedIssues ?? [], draft);

  // Memoize the bridge value: a fresh identity would notify every subscriber on every editor keystroke.
  const stepNav = useMemo(
    () => ({
      draft,
      issueCounts: counts,
      formIssueCount: formCount,
      selection,
      chooseForm: () => {
        setSelection({ kind: "form" });
      },
      choose: (stepId: string) => {
        setSelection({ kind: "step", stepId });
      },
      add: (title: string) => {
        const next = addStep(draft, title);
        mutate(next);
        const added = next.steps[next.steps.length - 1];
        if (added !== undefined) setSelection({ kind: "step", stepId: added.stepId });
      },
      rename: (stepId: string, title: string) => {
        mutate(renameStep(draft, stepId, title));
      },
      move: (stepId: string, delta: -1 | 1) => {
        mutate(moveStep(draft, stepId, delta));
      },
      remove: (stepId: string) => {
        mutate(removeStep(draft, stepId));
        if (selection.kind !== "form" && selection.stepId === stepId) {
          setSelection({ kind: "form" });
        }
      },
      chooseGroup: (stepId: string, groupId: string) => {
        setSelection({ kind: "group", stepId, groupId });
      },
      addGroup: (stepId: string, label: string) => {
        addGroupToStep(stepId, label);
      },
      renameGroup: (groupId: string, label: string) => {
        mutate(renameGroup(draft, groupId, label));
      },
      moveGroup: (stepId: string, groupId: string, delta: -1 | 1) => {
        mutate(moveGroupWithinStep(draft, stepId, groupId, delta));
      },
      removeGroup: (groupId: string) => {
        mutate(removeGroup(draft, groupId));
        if (selection.kind === "group" && selection.groupId === groupId) {
          setSelection({ kind: "step", stepId: selection.stepId });
        }
      },
    }),
    [draft, counts, formCount, selection, mutate],
  );
  usePublishBuilderRail(stepNav);

  /* Reconcile selection after replacing a draft so a deleted selected step cannot leave a blank column. */
  usePublishBuilderAssist(
    assist === undefined
      ? undefined
      : {
          endpoint: assist.endpoint,
          canPropose: assist.canPropose !== false,
          draft,
          draftUpdatedAt,
          library,
          accept: acceptAssistProposal,
        },
  );

  /* A card can save this form's draft without this screen. The refreshed read's newer draft is
     taken up, or the next turn is refused as stale and the next edit stores over the card's save.
     An edit on screen that is not stored yet is never replaced, and what is taken up is stored. */
  const servedAt = detail.draftUpdatedAt ?? undefined;
  const servedDraft = detail.draft;
  const adoptedAt = useRef(servedAt);
  const { writing, hasUnstoredEdit, markStored } = autosave;
  useEffect(() => {
    if (servedAt === undefined || servedAt === adoptedAt.current || writing) return;
    if (hasUnstoredEdit()) return;
    adoptedAt.current = servedAt;
    if (draftUpdatedAt !== undefined && servedAt <= draftUpdatedAt) return;
    setDraftUpdatedAt(servedAt);
    if (servedDraft === null) return;
    markStored(servedDraft);
    setDraft(servedDraft);
  }, [servedAt, servedDraft, draftUpdatedAt, writing, draft, hasUnstoredEdit, markStored]);

  // Publishing from a card ends the draft the tag was about, and only the refreshed read says so.
  const servedAssisted = detail.draftAgentAssisted;
  useEffect(() => {
    setAgentAssisted(servedAssisted);
  }, [servedAssisted]);

  async function reloadStoredDraft(): Promise<void> {
    const read = storedDraftReader.current;
    if (read === undefined) return;
    const stored = await read().catch(() => undefined);
    if (stored?.status !== "read") return;
    const next = storedAsDraft(stored.definition, detail.formId);
    if (next === undefined) return;
    autosave.markStored(next);
    setDraft(next);
  }

  /** Stops every save this screen can make, including a timer armed before the refusal landed. */
  function holdForDecision(): void {
    saveHeld.current = true;
    autosave.holdNow();
  }

  /** Restores the last draft the server holds, which the next autosave stores plainly. */
  function undoAssistantChange(): void {
    const held = refusedAccept;
    if (held === undefined) return;
    pendingAdopt.current = undefined;
    saveHeld.current = false;
    setKeeping(false);
    setRefusedAccept(undefined);
    autosave.markDirty();
    setDraft(held.before);
  }

  /** Keeps the content as the user's own: a plain save, under the refused token so it is recorded. */
  function keepAssistantChange(): void {
    const held = refusedAccept;
    if (held === undefined) return;
    pendingAdopt.current = { token: held.token };
    saveHeld.current = false;
    autosave.markDirty();
    setKeeping(true);
  }

  function acceptAssistProposal(
    proposedDraft: DraftForm,
    accept: AgentAccept,
  ): Promise<AcceptOutcome> {
    // The ref is read as well as the state: a refusal raises the hold before the render that shows the
    // choice, and an accept landing in that gap would never settle while a later keep sent its token.
    if (refusedAccept !== undefined || saveHeld.current) {
      return Promise.resolve({ saved: false, message: t("agent.card.note.acceptUndecided") });
    }
    // Before the token is registered, not through the render that follows: a timer armed by an
    // edit made while the accept was in flight would otherwise save that edit under this token,
    // writing the apply-draft row one revision before the proposal's own content.
    autosave.cancelArmed();
    const superseded = pendingAccept.current;
    superseded?.settle({ saved: false, message: t("agent.card.note.unreachable") });
    let settle: (outcome: AcceptOutcome) => void = () => undefined;
    const outcome = new Promise<AcceptOutcome>((resolve) => {
      let settled = false;
      settle = (value) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
    });
    // An accept still pending stored nothing, so the draft on screen is the assistant's own and
    // restoring it would be a plain save with no record. Undo has to land on the superseded accept's
    // `before`, which is the last draft the server holds.
    pendingAccept.current = { accept, before: superseded?.before ?? draft, settle };
    if (
      selection.kind === "step" &&
      !proposedDraft.steps.some((step) => step.stepId === selection.stepId)
    ) {
      setSelection({ kind: "form" });
    }
    mutate(proposedDraft);
    return outcome;
  }

  // Leaving unmounts the screen, which flushes a pending draft save but drops a pending settings save.
  const settingsUnsaved = settingsSaving || settingsError !== undefined;

  return (
    <div className="flex flex-col gap-6">
      <UnsavedGuard
        subject="draft"
        unload={autosave.writing || autosave.stranded || settingsUnsaved}
        leave={autosave.stranded || settingsUnsaved}
      />
      {/* Wrap the server-rendered node: crossing the client boundary removes React's static-child marker and
   otherwise produces a keyless child. */}
      <div className="qcms-page-header">
        <h1 id="qcms-form-details-heading" className="text-xl font-semibold text-(--color-text)">
          {t("forms.tab.builder")}
        </h1>
        <div className="qcms-page-header__actions" inert={refusedAccept !== undefined}>
          {formActions}
        </div>
      </div>
      {/* Two help discs ride this line; a tighter gap overlaps their 24px targets (WCAG 2.5.8). */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>{formMeta}</div>
        <AmbientSaveStatus
          isSaving={status === "saving" || settingsSaving}
          hasFailed={saveError !== undefined || settingsError !== undefined}
          savedAt={lastSavedAt}
        />
      </div>

      <SaveNotices paused={paused} saveError={saveError} />

      {refusedAccept !== undefined && (
        <AcceptRefusedChoice
          deciding={!keeping}
          onUndo={undoAssistantChange}
          onKeep={keepAssistantChange}
        />
      )}

      {/* Inert rather than unmounted: the user decides about content they can still read, and no control
          under it can take a press or a keystroke while they do. */}
      <div className="flex flex-col gap-6" inert={refusedAccept !== undefined}>
        {agentAssisted && (
          <div data-testid="qcms-builder-provenance">
            <AgentProvenanceTag />
          </div>
        )}

        <div className="qcms-navigated__panel">
          {selection.kind === "form" && (
            <>
              <FormNotices detail={detail} concurrentRead={concurrentNoticeRead} />
              <TextField
                label={t("forms.builder.formTitle")}
                value={textOf(draft.title, draft.defaultLocale)}
                onChange={(next) => {
                  mutate({ ...draft, title: { ...draft.title, [draft.defaultLocale]: next } });
                }}
              />

              <RulesLens draft={draft} library={library} issues={issues ?? []} />

              <ValidationPanel draft={draft} issues={issues} warnings={warnings} status={status} />

              <FormSettingsPanel
                settings={settings}
                challengeEnforceable={detail.challengeEnforceable}
                saveError={settingsError}
                onChange={setSettings}
              />
            </>
          )}
          {selection.kind === "step" && (
            <div>
              {selectedStep === undefined ? null : (
                <StepEditor
                  draft={draft}
                  step={selectedStep}
                  saveFlash={<AutosaveFlash savedAt={lastSavedAt} />}
                  library={library}
                  issues={issues}
                  /* Fold the entire pin batch through one draft mutation; separate calls would reuse the same closed-over
                 draft and lose earlier inserts. */
                  onAddPins={(pins, index, groupId) => {
                    mutate(
                      pins.reduce(
                        (next, pin, offset) =>
                          groupId === undefined
                            ? addPinAt(
                                next,
                                selectedStep.stepId,
                                pin.questionId,
                                pin.version,
                                index + offset,
                              )
                            : addPinToGroup(
                                next,
                                groupId,
                                pin.questionId,
                                pin.version,
                                index + offset,
                              ),
                        draft,
                      ),
                    );
                  }}
                  onMovePin={(questionId, version) => {
                    mutate(movePin(draft, questionId, version));
                  }}
                  onRemovePin={(questionId) => {
                    mutate(removePin(draft, questionId));
                  }}
                  onReorderPin={(questionId, delta, groupId) => {
                    mutate(
                      groupId === undefined
                        ? movePinWithinStep(draft, selectedStep.stepId, questionId, delta)
                        : movePinWithinGroup(draft, groupId, questionId, delta),
                    );
                  }}
                  onAddGroup={(label) => {
                    addGroupToStep(selectedStep.stepId, label);
                  }}
                  onOpenGroup={(groupId) => {
                    setSelection({ kind: "group", stepId: selectedStep.stepId, groupId });
                  }}
                  onMoveGroup={(groupId, delta) => {
                    mutate(moveGroupWithinStep(draft, selectedStep.stepId, groupId, delta));
                  }}
                  onRemoveGroup={(groupId) => {
                    mutate(removeGroup(draft, groupId));
                  }}
                />
              )}
            </div>
          )}
          {selection.kind === "group" && (
            <div>
              {selectedGroup === undefined || selectedGroupStep === undefined ? null : (
                <GroupPanel
                  key={selectedGroup.group.groupId}
                  draft={draft}
                  step={selectedGroupStep}
                  group={selectedGroup.group}
                  library={library}
                  issues={issues}
                  saveFlash={<AutosaveFlash savedAt={lastSavedAt} />}
                  onRename={(label) => {
                    mutate(renameGroup(draft, selectedGroup.group.groupId, label));
                  }}
                  onInstanceLabel={(template) => {
                    mutate(setGroupInstanceLabel(draft, selectedGroup.group.groupId, template));
                  }}
                  onCount={(count) => {
                    mutate(setGroupCount(draft, selectedGroup.group.groupId, count));
                  }}
                  onPresentation={(presentation) => {
                    mutate(setGroupPresentation(draft, selectedGroup.group.groupId, presentation));
                  }}
                  onAddPins={(pins, index) => {
                    mutate(
                      pins.reduce(
                        (next, pin, offset) =>
                          addPinToGroup(
                            next,
                            selectedGroup.group.groupId,
                            pin.questionId,
                            pin.version,
                            index + offset,
                          ),
                        draft,
                      ),
                    );
                  }}
                  onMovePin={(questionId, version) => {
                    mutate(movePin(draft, questionId, version));
                  }}
                  onRemovePin={(questionId) => {
                    mutate(removePin(draft, questionId));
                  }}
                  onReorderPin={(questionId, delta) => {
                    mutate(
                      movePinWithinGroup(draft, selectedGroup.group.groupId, questionId, delta),
                    );
                  }}
                />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * The choice a refused accept leaves: the assistant's content is on screen and stored nowhere, so it is
 * either undone or kept as the user's own edit and recorded as such.
 */
function AcceptRefusedChoice({
  deciding,
  onUndo,
  onKeep,
}: {
  readonly deciding: boolean;
  readonly onUndo: () => void;
  readonly onKeep: () => void;
}) {
  return (
    <div data-testid="qcms-builder-accept-choice">
      <Alert variant="warning">
        <div className="flex flex-col gap-3">
          <span>{t("forms.builder.assistantChangeRefused")}</span>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" isDisabled={!deciding} onPress={onUndo}>
              {t("forms.builder.assistantChangeUndo")}
            </Button>
            <Button variant="ghost" size="sm" isDisabled={!deciding} onPress={onKeep}>
              {t("forms.builder.assistantChangeKeep")}
            </Button>
          </div>
        </div>
      </Alert>
    </div>
  );
}

function FormNotices({
  detail,
  concurrentRead,
}: {
  readonly detail: FormDetail;
  readonly concurrentRead: boolean;
}) {
  const [dismissed, setDismissed] = useState(concurrentRead);
  const closed = detail.status === "closed";
  if (!closed && dismissed) return null;

  return (
    <div className="flex flex-col gap-2">
      {closed && <Alert variant="info">{t("forms.builder.closed")}</Alert>}
      {!dismissed && (
        <ConcurrentNotice
          onDismiss={() => {
            setDismissed(true);
          }}
        />
      )}
    </div>
  );
}

function ConcurrentNotice({ onDismiss }: { readonly onDismiss: () => void }) {
  return (
    <Alert variant="info">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <span>{t("forms.builder.concurrent")}</span>
        <Button
          variant="ghost"
          size="sm"
          onPress={() => {
            try {
              document.cookie = concurrentNoticeCookie(window.location.protocol === "https:");
            } catch {
              // A blocked preference cookie must not prevent dismissal for this visit.
            }
            onDismiss();
          }}
        >
          {t("forms.builder.concurrentDismiss")}
        </Button>
      </div>
    </Alert>
  );
}
