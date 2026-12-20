"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { SaveDraftState, ValidateDraftState } from "./builder-state.ts";
import { unsaveableReason, type UnsaveableReason } from "./draft.ts";
import type { DraftForm, FormIssue } from "./types.ts";

// Both editing screens must share save ordering and teardown behavior; independent loops can diverge and lose drafts.

export const AUTOSAVE_DEBOUNCE_MS = 600;

export type BuilderStatus = "idle" | "validating" | "saved" | "saving" | "error";

export interface DraftAutosave {
  // Undefined means unchecked, never an empty successful verdict.
  readonly issues: readonly FormIssue[] | undefined;
  // Track advisories separately; they never increase the blocking issue count.
  readonly warnings: readonly FormIssue[];
  readonly status: BuilderStatus;

  readonly lastSavedAt: string | undefined;
  readonly saveError: string | undefined;

  readonly paused: UnsaveableReason | undefined;
  /** A save is armed or in flight; an unload would cut it short. */
  readonly writing: boolean;
  /** An edit no save will store until the user acts: paused, held, or refused by the server. */
  readonly stranded: boolean;
  // Do not save until an edit is recorded: the first server-seeded document may not be stored at all.
  readonly markDirty: () => void;
  // Feed out-of-loop settings stores into the same strip so the screen retains one save statement.
  readonly markSavedAt: (instant: string) => void;
  /* Holds the loop in the turn the caller decides to hold it. The `hold` prop reaches the loop only
     through a render, by which time a timer armed before the decision has already fired. */
  readonly holdNow: () => void;
  /* Drops an armed timer in the turn the caller replaces the draft. The edit it carries is the one
     being replaced, and the render that would cancel it comes a timer tick too late, so the save
     would otherwise go out under whatever the caller registered in the meantime. */
  readonly cancelArmed: () => void;
  /** An edit is on screen that no save has stored yet: waiting, in flight, refused, paused or held. */
  readonly hasUnstoredEdit: () => boolean;
  /** Takes `next` as already stored, so it is not saved again when it becomes the draft. */
  readonly markStored: (next: DraftForm) => void;
}

export function useDraftAutosave({
  draft,
  initialVerdict,
  hold,
  saveDraft,
  validateDraft,
  onSaved,
}: {
  readonly draft: DraftForm;
  /* Stops this screen saving at all, including the unmount flush, while the screen owes the user a
     decision about what is on it. */
  readonly hold?: boolean;
  // Seed only a real server verdict; an empty fallback would falsely claim publishability.
  readonly initialVerdict?: {
    readonly issues: readonly FormIssue[];
    readonly warnings: readonly FormIssue[];
  };
  // Bind the action to the route form ID so client state cannot retarget saves.
  readonly saveDraft: (draft: DraftForm) => Promise<SaveDraftState>;
  readonly validateDraft: (draft: DraftForm) => Promise<ValidateDraftState>;

  readonly onSaved?: (saved: SaveDraftState) => void;
}): DraftAutosave {
  const [issues, setIssues] = useState<readonly FormIssue[] | undefined>(initialVerdict?.issues);
  const [warnings, setWarnings] = useState<readonly FormIssue[]>(initialVerdict?.warnings ?? []);
  const [status, setStatus] = useState<BuilderStatus>("idle");
  // Keep the raw instant for ordering saves; formatted minute precision cannot distinguish every save.
  const [lastSavedAt, setLastSavedAt] = useState<string | undefined>(undefined);
  const [saveError, setSaveError] = useState<string | undefined>(undefined);

  const isDirty = useRef(false);
  const [edited, setEdited] = useState(false);

  // The first draft may never have been stored, so nothing counts as stored until a save says so.
  const stored = useRef<DraftForm | undefined>(undefined);
  const adopted = useRef<DraftForm | undefined>(undefined);
  const latest = useRef<DraftForm>(draft);
  latest.current = draft;

  // Retain the latest debounced edit so unmount cleanup can flush it before the timer runs.
  const pending = useRef<DraftForm | undefined>(undefined);

  // Keep action callbacks out of debounce dependencies: revalidation changes their identity and would trigger a perpetual save loop.
  const actions = useRef({ saveDraft, validateDraft, onSaved });
  actions.current = { saveDraft, validateDraft, onSaved };

  const hasUnstoredEdit = useCallback(
    () => isDirty.current && latest.current !== stored.current,
    [],
  );
  const markStored = useCallback((next: DraftForm) => {
    stored.current = next;
    adopted.current = next;
  }, []);

  const paused = unsaveableReason(draft);

  const held = useRef(hold === true);
  held.current = hold === true;

  // The armed debounce timer, which a hold raised between arming and firing has to cancel.
  const armed = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const cancelArmed = (): void => {
    if (armed.current !== undefined) {
      clearTimeout(armed.current);
      armed.current = undefined;
    }
    // The edit that timer carried is the one being dropped, so the unmount flush must not find it.
    pending.current = undefined;
  };

  useEffect(() => {
    if (draft === adopted.current) {
      pending.current = undefined;
      return undefined;
    }
    if (!isDirty.current || paused !== undefined || hold === true) return undefined;
    setStatus("saving");
    pending.current = draft;
    const timer = setTimeout(() => {
      armed.current = undefined;
      if (held.current) return;
      // Claim before sending so teardown cannot flush the same edit twice.
      pending.current = undefined;
      void (async () => {
        const saved = await actions.current.saveDraft(draft);
        if (saved.status === "error") {
          setSaveError(saved.message);
          setStatus("error");
          return;
        }
        stored.current = draft;
        actions.current.onSaved?.(saved);
        setIssues(saved.issues);
        setWarnings(saved.warnings);
        setSaveError(undefined);
        setLastSavedAt(new Date().toISOString());
        setStatus("validating");

        const validated = await actions.current.validateDraft(draft);
        if (validated.status === "error") {
          // Keep the store response verdict when refresh fails; replacing it with zero would fabricate an all-clear.
          setStatus("error");
          return;
        }
        setIssues(validated.issues);
        setWarnings(validated.warnings);
        setStatus("saved");
      })();
    }, AUTOSAVE_DEBOUNCE_MS);
    armed.current = timer;
    return () => {
      clearTimeout(timer);
      if (armed.current === timer) armed.current = undefined;
    };
  }, [draft, paused, hold]);

  // Flush the latest edit on unmount before clearing the debounce so route navigation cannot discard a pending save.
  useEffect(() => {
    return () => {
      const unsaved = pending.current;
      pending.current = undefined;
      if (unsaved === undefined || held.current) return;
      void actions.current.saveDraft(unsaved);
    };
  }, []);

  return {
    issues,
    warnings,
    status,
    lastSavedAt,
    saveError,
    paused,
    writing: status === "saving",
    stranded: edited && (paused !== undefined || saveError !== undefined || hold === true),
    markDirty: () => {
      isDirty.current = true;
      setEdited(true);
    },
    markSavedAt: setLastSavedAt,
    holdNow: () => {
      held.current = true;
      cancelArmed();
    },
    cancelArmed,
    hasUnstoredEdit,
    markStored,
  };
}
