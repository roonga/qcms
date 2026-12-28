"use client";

import { A2UIStepRenderer, expandRepeatGroups } from "@roonga/qcms-ui";
import type {
  A2UIAnswerValue,
  A2UIErrors,
  A2UIStepDocument,
  A2UIValues,
  ComparisonFailure,
} from "@roonga/qcms-ui";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent, RefObject } from "react";

import { HydrationMarker } from "@/components/hydration-marker";
import { useAppLocale } from "@/components/locale-context";
import { useAppearance, useFormLanguage } from "@/components/appearance-context";
import { stepChrome, stepHref, type ShellChrome } from "@/components/portal-shell";
import {
  diffFlow,
  cssEscape,
  focusQuestion,
  nextFocusTargetAfterRemoval,
  questionIdOf,
  type FlowDelta,
  type FlowView,
} from "@/lib/a11y";
import {
  answerKey,
  commitsOnFocusExit,
  holdsAnswer,
  isRecorded,
  recordedAnswers,
  visibleErrors,
  withConfirmed,
  withIssued,
  withRejection,
  withRollback,
  withServerHeld,
  withoutAnswers,
  withoutRejection,
  withoutValues,
  type PostedRecord,
  type RejectedAnswers,
} from "@/lib/answer-record";
import {
  comparisonFieldErrors,
  missingOnStep,
  refusalsOnStep,
  requiredFieldErrors,
  stepSummaryEntries,
} from "@/lib/error-summary";
import {
  countRefusalAfterSuccess,
  failureAfterSuccess,
  owedAfterSuccess,
  refusalOutcome,
  withOwedAnswer,
  type FlowFailure,
  type FlowSuccess,
  type RefusalOutcome,
} from "@/lib/flow-outcome";
import { t } from "@/lib/i18n/en";
import { withoutLegacyFormTitle } from "@/lib/legacy-form-title";
import { documentTitle, stepHeading, stepTitle, type StepProgress } from "@/lib/page-title";
import { RENDERER_MESSAGES } from "@/lib/renderer-messages";
import { buttonClass } from "@/lib/ui";
import {
  authorMessageFor,
  defaultAnswerMessage,
  errorCodeOf,
  errorDetailsOf,
  firstAnswerRejection,
} from "@/lib/validation-message";
import {
  commitMoments,
  documentForVisible,
  messagesOf,
  DEFAULT_COMMIT_MOMENT,
} from "@/lib/visible";
import { rosterMap } from "@/lib/rosters";
import {
  readSubmitRefusal,
  refusalTarget,
  renderedViewOffset,
  type SubmitRefusal,
} from "@/lib/submit-refusal";
import {
  focusAfterAdd,
  focusAfterRemoval,
  groupLabel,
  instanceLabelTemplates,
  resolvedInstanceLabel,
  viewNarrowing,
} from "@/lib/repeat";
import type { CommitMoment } from "@/lib/visible";
import {
  entryCursor,
  entryPosition,
  traversal,
  undoDistance,
  viewAddress,
  viewState,
} from "@/lib/step-history";
import type { RosterOpResponse, StepResponse } from "@/lib/server/api";

async function readJsonSafely(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return undefined;
  }
}

/**
 * The typed code is read as well as the status because the not-visible refusal shares
 * the 409 with the terminal ones. The body is read once here: two predicates that each
 * read it left the second reading a consumed body.
 */
async function readRefusal(res: Response): Promise<RefusalOutcome> {
  return refusalOutcome(res.status, errorCodeOf(await readJsonSafely(res)));
}

type RoundTrip = "ok" | "failed" | "leaving";

/** The failure a notice is drawn for, with the sequence that keys its alert. */
type Outstanding = { readonly op: FlowFailure; readonly seq: number } | undefined;

function branchAnnouncement(added: readonly string[], removed: readonly string[]): string {
  if (added.length > 0) {
    return added.length === 1
      ? t("announce.branchAdded.one")
      : t("announce.branchAdded.other", { count: added.length });
  }
  if (removed.length > 0) {
    return removed.length === 1
      ? t("announce.branchRemoved.one")
      : t("announce.branchRemoved.other", { count: removed.length });
  }
  return "";
}

const flowViewOf = (snapshot: StepResponse): FlowView => ({
  // The rendered step, not `flowState.currentStep`, which is the derived
  // first-incomplete step and may differ (ADR-28).
  stepId: snapshot.step?.stepId ?? null,
  // Two views of one paginated step share a step id, so without the instance a Continue
  // between them would be no navigation at all.
  instanceId: snapshot.view.instanceId,
  stepIndex: snapshot.progress.stepIndex,
  visibleQuestions: snapshot.flowState.visibleQuestions,
});

function totalAnnouncement(total: number): string {
  return total === 1 ? t("announce.totalChanged.one") : t("announce.totalChanged.other", { total });
}

/**
 * The announcer is the page's only live region (`docs/a11y.md`), so this is the one
 * sentence a projection speaks. Priority: a step change, then becoming ready, then a
 * branch count; a changed total rides on the last two because nothing else voices it.
 */
function announcementText(
  delta: FlowDelta,
  becameReady: boolean,
  progress: StepProgress,
  /** A paginated view's instance name, else the step's heading. */
  title: string | undefined,
  totalChanged: boolean,
): string {
  const { current, total } = progress;
  if (delta.stepChanged) {
    return title
      ? t("announce.stepChange", { current, total, title })
      : t("announce.stepChangeNoTitle", { current, total });
  }
  const change = becameReady ? t("announce.ready") : branchAnnouncement(delta.added, delta.removed);
  if (!totalChanged) return change;
  return change === "" ? totalAnnouncement(total) : `${change} ${totalAnnouncement(total)}`;
}

/**
 * The within-step focus policy, for the cases where focus would otherwise fall to
 * `<body>`. A branch insert keeps focus on the answered control, and step navigation is
 * handled separately, so both are no-ops here.
 */
function recoverFocus(args: {
  readonly container: HTMLElement | null;
  readonly focused: string;
  readonly delta: FlowDelta;
  readonly previousVisible: readonly string[];
  readonly nextVisible: ReadonlySet<string>;
}): void {
  const focusLost = document.activeElement === null || document.activeElement === document.body;
  const { container } = args;
  if (container === null) return;
  if (args.delta.removed.includes(args.focused)) {
    const target = nextFocusTargetAfterRemoval(
      args.previousVisible,
      args.focused,
      args.nextVisible,
    );
    if (target !== undefined && focusQuestion(container, target)) return;
    const heading = container.querySelector<HTMLElement>("h1, h2");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus();
    }
  } else if (args.nextVisible.has(args.focused) && focusLost) {
    focusQuestion(container, args.focused);
  }
}

function rosterAnnouncement(input: {
  readonly op: "add" | "remove";
  readonly before: readonly string[];
  readonly after: readonly string[];
  readonly instanceId: string | undefined;
  readonly templates: ReadonlyMap<string, string>;
  readonly groupId: string;
  /** The group paginates this step, so the new instance is not on the page (ADR-28). */
  readonly paginated: boolean;
}): string {
  const { op, before, after, instanceId, templates, groupId, paginated } = input;
  if (op === "add") {
    const added = after.find((id) => !before.includes(id));
    const label =
      added === undefined ? undefined : resolvedInstanceLabel(templates, groupId, after, added);
    const named = { label: label ?? groupId };
    return paginated ? t("repeat.addedOnNextView", named) : t("repeat.added", named);
  }
  const label =
    instanceId === undefined
      ? undefined
      : resolvedInstanceLabel(templates, groupId, before, instanceId);
  const named = label ?? groupId;
  return after.length === 0
    ? t("repeat.removedLast", { label: named })
    : t("repeat.removed", { label: named, count: after.length });
}

function ActionNotices({
  failure,
  countRefused,
  countGroup,
  countRef,
  onRetry,
}: {
  readonly failure: { readonly seq: number } | undefined;
  readonly countRefused: boolean;
  /** The refused group's label, or `undefined` when the step does not hold it. */
  readonly countGroup: string | undefined;
  readonly countRef: RefObject<HTMLDivElement | null>;
  readonly onRetry: () => void;
}) {
  return (
    <>
      {failure !== undefined ? (
        <div
          // Keyed by sequence, so a second failure is a fresh alert and is announced
          // again rather than being an unchanged node.
          key={failure.seq}
          data-testid="flow-failure"
          className="flex flex-wrap items-center justify-between gap-3 rounded-(--radius-card) border border-(--color-danger) bg-(--color-danger-subtle) p-4"
        >
          <p role="alert" className="text-sm text-(--color-danger-fg)">
            {t("session.lost.body")}
          </p>
          <button
            type="button"
            className={buttonClass("secondary")}
            onClick={onRetry}
            data-testid="retry-action"
          >
            {t("action.retry")}
          </button>
        </div>
      ) : null}
      {countRefused ? (
        // The same card the no-JS path draws this refusal in, and focusable for the same
        // reason the error summary is: it is the one refusal with no field to send
        // anybody to.
        <div
          ref={countRef}
          role="alert"
          tabIndex={-1}
          data-testid="count-refusal"
          className="rounded-(--radius-card) border border-(--color-danger) bg-(--color-danger-subtle) p-4 outline-none"
        >
          <p className="text-sm text-(--color-danger-fg)">
            {countGroup === undefined
              ? t("repeat.countOutOfRange")
              : t("repeat.countOutOfRangeNamed", { group: countGroup })}
          </p>
        </div>
      ) : null}
    </>
  );
}

export function StepFlow({
  sessionId,
  initial,
  basePath,
  onChrome,
}: {
  readonly sessionId: string;
  readonly initial: StepResponse;
  /**
   * A prop and not a derivation: a client component cannot read the request header the
   * proxy resolved the environment on, and parsing `window.location` would make every
   * address below depend on the one the browser happens to be at (Q21).
   */
  readonly basePath: string;
  /** Hands the indicator and rail up to the shell `ProgressiveStep` keeps across the swap. */
  readonly onChrome: (chrome: ShellChrome) => void;
}) {
  const [snapshot, setSnapshot] = useState<StepResponse>(initial);
  // Seeded from the answers the server already holds, or a resumed step renders empty
  // over answers the server has. Display state only: visibility and the Continue gate
  // stay the API's (R2).
  const [values, setValues] = useState<A2UIValues>(initial.values);
  const locale = useAppLocale();
  const formLanguage = useFormLanguage();
  // Which value the API refused per question. The displayed errors are derived from that
  // plus the values on screen, so a message lives exactly as long as the value it
  // describes.
  const [rejected, setRejected] = useState<RejectedAnswers>({});
  // The same refusals, readable from a queued callback: the Continue gate runs behind any
  // answer post the click itself caused and must see what that post recorded.
  const rejectedRef = useRef<RejectedAnswers>(rejected);
  const errors: A2UIErrors = useMemo(() => visibleErrors(rejected, values), [rejected, values]);
  // Focus moves to the summary on the counter's bump and on nothing else: its entries
  // change as the respondent corrects fields, and following that would pull them out of
  // the field they are typing in.
  const [showSummary, setShowSummary] = useState(false);
  const [summaryRequest, setSummaryRequest] = useState(0);
  // The sequence number keys the alert, so a second failure of the same operation is a
  // new node and is announced again.
  const [failure, setFailure] = useState<Outstanding>(undefined);
  // The same notice, readable from a queued navigation: the press has to see the answer
  // save it is about to move over.
  const failureRef = useRef<Outstanding>(undefined);
  // Every answer the notice stands for, in the order they were typed.
  const owedRef = useRef<readonly string[]>([]);
  // The guard refuses a second navigation while one is pending, which is what keeps a
  // double press from advancing or submitting twice. The ref is the guard, because a
  // gesture is not a render away; the state draws it.
  const intentRef = useRef(false);
  const [intentPending, setIntentPending] = useState(false);
  // Set once the page is being replaced. Nothing queued after that runs, so a late press
  // cannot race the navigation away.
  const leavingRef = useRef(false);
  const [announcement, setAnnouncement] = useState("");
  const [busyGroup, setBusyGroup] = useState<string | undefined>(undefined);
  const [rosterStatus, setRosterStatus] = useState<
    { readonly groupId: string; readonly message: string } | undefined
  >(undefined);
  /**
   * `primary` is the landing for a press whose own control left the page: a paginated
   * group's Add puts the new instance on a page of its own and takes the Add control off
   * this one, so there is nothing here to go back to.
   */
  const [pendingFocus, setPendingFocus] = useState<
    { readonly kind: "field"; readonly id: string } | { readonly kind: "primary" } | undefined
  >(undefined);
  const valuesRef = useRef<A2UIValues>(values);
  valuesRef.current = values;
  // Updated only where the snapshot changes, never on every render: a render-time
  // reassignment could clobber a fresh server response with stale state from an
  // interleaved re-render, making a just-completed answer look unfinished.
  const snapshotRef = useRef<StepResponse>(snapshot);
  // Answer posts and navigations are serialized on one queue: a follow-up answer must
  // not overtake the answer that made its question visible, and a Continue must evaluate
  // its gate only after any in-flight answer has landed.
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const lastPostedRef = useRef<PostedRecord>(recordedAnswers(initial.values));
  // A second record rather than a reading of the first, because the first deliberately
  // holds in-flight values: with two overlapping refusals of one question, the second
  // post's predecessor in the optimistic record is the first post's refused value.
  const confirmedRef = useRef<PostedRecord>(recordedAnswers(initial.values));
  const rosters = useMemo(() => rosterMap(snapshot.rosters), [snapshot.rosters]);
  const view = useMemo(() => viewNarrowing(snapshot.view), [snapshot.view]);
  // Expanded here rather than left to the renderer because the commit moments and the
  // error summary have to key on the same post-expansion field names.
  const expandedStep = useMemo<A2UIStepDocument | null>(() => {
    if (snapshot.step === null) return null;
    const step = withoutLegacyFormTitle(
      snapshot.step,
      snapshot.compilerVersion,
    ) as unknown as A2UIStepDocument;
    return {
      stepId: step.stepId,
      root: expandRepeatGroups(step.root, { rosters, ...(view !== undefined ? { view } : {}) }),
    };
  }, [snapshot.step, snapshot.compilerVersion, rosters, view]);
  const moments = useMemo(
    () =>
      expandedStep === null
        ? (new Map() as ReadonlyMap<string, CommitMoment>)
        : commitMoments(expandedStep),
    [expandedStep],
  );

  const fieldsRef = useRef<HTMLDivElement>(null);
  const prevFlowRef = useRef<FlowView | undefined>(undefined);
  const focusedAtUpdateRef = useRef<string | undefined>(undefined);
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const countNoticeRef = useRef<HTMLDivElement>(null);
  // The notices and the buttons together: a notice that appears above them pushes the
  // button that caused it off a phone's screen, so the pair is what gets scrolled to.
  const actionsRef = useRef<HTMLDivElement>(null);
  const [countRefused, setCountRefused] = useState(false);
  const [countGroupId, setCountGroupId] = useState<string | undefined>(undefined);
  const countRefusedRef = useRef(false);
  /**
   * The sweep's own missing set, which outranks the rendered step's flow state for one
   * render: the press submitted a snapshot the sweep disagreed with, and the API said
   * which fields it refused rather than leaving them to be re-derived.
   */
  const [submitMissing, setSubmitMissing] = useState<readonly string[]>([]);
  /** The comparisons the last sweep refused (ADR-47), by id until a render resolves them. */
  const [submitComparisons, setSubmitComparisons] = useState<readonly ComparisonFailure[]>([]);
  const prevReadyRef = useRef<boolean>(initial.flowState.readyToSubmit);
  const prevTotalRef = useRef<number>(initial.progress.totalVisibleSteps);
  const titleBrand = useAppearance()?.titleBrand;

  // Keeps the ref the queued gate reads in step with the state.
  const updateRejected = useCallback(
    (update: (previous: RejectedAnswers) => RejectedAnswers): void => {
      rejectedRef.current = update(rejectedRef.current);
      setRejected(rejectedRef.current);
    },
    [],
  );

  // Keeps the refs the queued presses read in step with the state they draw.
  const updateFailure = useCallback((update: (previous: Outstanding) => Outstanding): void => {
    failureRef.current = update(failureRef.current);
    setFailure(failureRef.current);
  }, []);

  const updateCountRefused = useCallback((update: (previous: boolean) => boolean): void => {
    countRefusedRef.current = update(countRefusedRef.current);
    setCountRefused(countRefusedRef.current);
  }, []);

  const reportFailure = useCallback(
    (op: FlowFailure): void => {
      owedRef.current = withOwedAnswer(owedRef.current, op);
      updateFailure((previous) => ({ op, seq: (previous?.seq ?? 0) + 1 }));
    },
    [updateFailure],
  );

  // Drops the notices a successful round trip makes stale, or they sit on the card for
  // the rest of a session that is saving normally.
  const noteSuccess = useCallback(
    (success: FlowSuccess): void => {
      owedRef.current = owedAfterSuccess(owedRef.current, success);
      updateFailure((previous) =>
        failureAfterSuccess(previous?.op, success) === undefined ? undefined : previous,
      );
      updateCountRefused((previous) => countRefusalAfterSuccess(previous, success));
      // An answer makes the sweep's set stale wholesale: whatever is still missing is in
      // the fresh flow state that answer came back with. A comparison reads two answers,
      // so either side moving retires it, which is the same moment.
      if (success.kind === "answer") {
        setSubmitMissing([]);
        setSubmitComparisons([]);
      }
    },
    [updateCountRefused, updateFailure],
  );

  // The page's server render owns the screen for a terminal refusal, so the wording for
  // each lives in one place rather than drifting between the two transports.
  const reloadFlow = useCallback((): void => {
    leavingRef.current = true;
    window.location.assign(`${basePath}/s/${encodeURIComponent(sessionId)}`);
  }, [basePath, sessionId]);

  // Returns whether the API accepted the answer, which is what decides whether the
  // optimistic record entry stands or is rolled back.
  const sendAnswer = useCallback(
    async (name: string, value: A2UIAnswerValue | undefined): Promise<boolean> => {
      try {
        const res = await fetch(`${basePath}/s/${encodeURIComponent(sessionId)}/answers`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          // The committed cursor, so the API re-renders this step rather than advancing
          // as a side effect of answering (ADR-28).
          body: JSON.stringify({
            questionId: name,
            value: value ?? null,
            step: snapshotRef.current.progress.stepIndex,
          }),
        });
        if (res.status === 200) {
          const next = (await res.json()) as StepResponse;
          focusedAtUpdateRef.current = questionIdOf(document.activeElement);
          // Synchronously, not only via the render, so a queued navigation chained right
          // after this post reads fresh state.
          snapshotRef.current = next;
          setSnapshot(next);
          // The refused value is no longer what the server holds, so its message can
          // never apply again even if the respondent re-enters that value.
          updateRejected((prev) => withoutRejection(prev, name));
          noteSuccess({ kind: "answer", questionId: name });
          return true;
        }
        if (res.status === 422) {
          const rejection = firstAnswerRejection(errorDetailsOf(await readJsonSafely(res)));
          const authored = authorMessageFor(
            messagesOf(snapshotRef.current.step as unknown as A2UIStepDocument | null).get(name),
            rejection?.constraint,
          );
          const message = authored ?? defaultAnswerMessage(rejection, t("answer.invalid"));
          updateRejected((prev) => withRejection(prev, name, value, message));
          // The server answered about this question, so a notice saying it could not be
          // reached is no longer true of it.
          noteSuccess({ kind: "answer", questionId: name });
          return false;
        }
        const outcome = await readRefusal(res);
        if (outcome === "reload") {
          reloadFlow();
          return false;
        }
        if (outcome === "notVisible") {
          const at = snapshotRef.current.progress.stepIndex;
          if ((await doNavigate(at)) === "failed") reportFailure({ kind: "refresh" });
          return false;
        }
        reportFailure({ kind: "answer", questionId: name });
        return false;
      } catch {
        reportFailure({ kind: "answer", questionId: name });
        return false;
      }
    },
    [sessionId],
  );

  const postAnswer = useCallback(
    (name: string, value: A2UIAnswerValue | undefined): void => {
      // Already recorded, or a post carrying it is in flight: re-posting is a redundant
      // append that also queues a round trip ahead of the advance guard.
      if (isRecorded(lastPostedRef.current, name, value)) return;
      const key = answerKey(value);
      lastPostedRef.current = withIssued(lastPostedRef.current, name, value);
      queueRef.current = queueRef.current.then(async () => {
        if (leavingRef.current) return;
        const accepted = await sendAnswer(name, value);
        if (accepted) {
          confirmedRef.current = withConfirmed(confirmedRef.current, name, value);
          return;
        }
        // The predecessor is read here rather than at issue time, and out of the
        // confirmed record rather than the optimistic one: the queue is serial, so by now
        // every earlier post for this question has resolved.
        lastPostedRef.current = withRollback(
          lastPostedRef.current,
          confirmedRef.current,
          name,
          key,
        );
      });
    },
    [sendAnswer],
  );

  /**
   * A field the sweep reports as unanswered is unanswered on the server, whatever this
   * page shows: another tab's retraction leaves a value here the API does not hold. It
   * goes with the record of posting it, or no gesture can confirm the field again.
   */
  const forgetMissing = useCallback((missing: readonly string[]): void => {
    if (missing.length === 0) return;
    setValues((previous) => withoutValues(previous, missing));
    lastPostedRef.current = withoutAnswers(lastPostedRef.current, missing);
    confirmedRef.current = withoutAnswers(confirmedRef.current, missing);
  }, []);

  /**
   * Re-posts every answer whose save is owed, oldest first, before a press moves off the
   * step. Sent inline, because `postAnswer` appends to the queue this already runs in and
   * would land after the navigation. The first one still unreachable stops the press.
   */
  const resendOwed = useCallback(async (): Promise<boolean> => {
    for (const questionId of [...owedRef.current]) {
      // A re-read of the step settles everything owed, so what the round started with
      // can be stale by now.
      if (!owedRef.current.includes(questionId)) continue;
      const value = valuesRef.current[questionId];
      if (value === undefined && !holdsAnswer(lastPostedRef.current, questionId)) {
        // Nothing left to save: the control is empty and the server holds no answer to
        // retract.
        noteSuccess({ kind: "answer", questionId });
        continue;
      }
      const key = answerKey(value);
      lastPostedRef.current = withIssued(lastPostedRef.current, questionId, value);
      if (await sendAnswer(questionId, value)) {
        confirmedRef.current = withConfirmed(confirmedRef.current, questionId, value);
        continue;
      }
      lastPostedRef.current = withRollback(
        lastPostedRef.current,
        confirmedRef.current,
        questionId,
        key,
      );
      break;
    }
    return owedRef.current.length === 0;
  }, [noteSuccess, sendAnswer]);

  const applyRosterOp = useCallback(
    (op: "add" | "remove", groupId: string, instanceId: string | undefined): void => {
      const before = rosterMap(snapshotRef.current.rosters)[groupId] ?? [];
      const paginatedBefore = snapshotRef.current.view.groupId === groupId;
      setBusyGroup(groupId);
      queueRef.current = queueRef.current.then(async () => {
        if (leavingRef.current) return;
        try {
          const res = await fetch(`${basePath}/s/${encodeURIComponent(sessionId)}/roster`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              op,
              groupId,
              ...(instanceId !== undefined ? { instanceId } : {}),
              step: snapshotRef.current.progress.stepIndex,
            }),
          });
          if (res.status !== 200) {
            if ((await readRefusal(res)) === "reload") {
              reloadFlow();
              return;
            }
            setRosterStatus({ groupId, message: t("repeat.failed") });
            return;
          }
          const next = (await res.json()) as RosterOpResponse;
          snapshotRef.current = next;
          setSnapshot(next);
          noteSuccess({ kind: "roster" });
          // A new instance is a fresh gesture, not a refused one: its own questions are
          // not gaps yet. The next press draws the summary again from the API's answer.
          setShowSummary(false);
          const after = rosterMap(next.rosters)[groupId] ?? [];
          const templates = instanceLabelTemplates(next.step as unknown as A2UIStepDocument | null);
          setRosterStatus({
            groupId,
            message: rosterAnnouncement({
              op,
              before,
              after,
              instanceId,
              templates,
              groupId,
              paginated: paginatedBefore,
            }),
          });
          const landing =
            op === "add"
              ? focusAfterAdd(next.minted, groupId, paginatedBefore)
              : focusAfterRemoval(before, instanceId ?? "", groupId);
          setPendingFocus(
            landing === undefined ? { kind: "primary" } : { kind: "field", id: landing },
          );
        } catch {
          setRosterStatus({ groupId, message: t("repeat.failed") });
        } finally {
          setBusyGroup(undefined);
        }
      });
    },
    [sessionId],
  );

  const addInstance = useCallback(
    (groupId: string): void => {
      applyRosterOp("add", groupId, undefined);
    },
    [applyRosterOp],
  );

  const removeInstance = useCallback(
    (groupId: string, instanceId: string): void => {
      applyRosterOp("remove", groupId, instanceId);
    },
    [applyRosterOp],
  );

  const handleChange = useCallback(
    (name: string, value: A2UIAnswerValue | undefined): void => {
      setValues((prev) => {
        const next = { ...prev };
        if (value === undefined) delete next[name];
        else next[name] = value;
        return next;
      });
      // ADR-31's commit moment. The moment comes from the compiled document because the
      // value alone cannot separate a singleChoice OptionId from a date or a long-text
      // string, and a change mid-entry is a keystroke rather than an answer.
      const moment = moments.get(name) ?? DEFAULT_COMMIT_MOMENT;
      if (moment === "change") {
        postAnswer(name, value);
        return;
      }
      // A previously answered `completion` control posts its ADR-33 retraction here:
      // the adapter surfaces the clear with no blur behind it, so this change event is
      // the commit moment. A never-answered clear is not an answer and posts nothing.
      if (
        moment === "completion" &&
        value === undefined &&
        holdsAnswer(lastPostedRef.current, name)
      ) {
        postAnswer(name, value);
      }
    },
    [moments, postAnswer],
  );

  const handleBlur = useCallback(
    (name: string): void => {
      const value = valuesRef.current[name];
      const moment = moments.get(name) ?? DEFAULT_COMMIT_MOMENT;
      if (!commitsOnFocusExit(lastPostedRef.current, name, value, moment)) return;
      postAnswer(name, value);
    },
    [moments, postAnswer],
  );

  // The summary is what the press answers, so a branch sentence from an earlier answer is
  // not left above it for the next read of the page.
  const requestSummary = useCallback((): void => {
    setAnnouncement("");
    setShowSummary(true);
    setSummaryRequest((count) => count + 1);
  }, []);

  /**
   * Recorded against the value the server holds for each refused field, so the message
   * lives exactly as long as that value does, as an answer-save refusal's does.
   */
  const showRefusedFields = useCallback(
    (refusal: SubmitRefusal): void => {
      if (refusal.invalid.length === 0) return;
      const snap = snapshotRef.current;
      const messages = messagesOf(snap.step as unknown as A2UIStepDocument | null);
      updateRejected((previous) => {
        let next = previous;
        for (const entry of refusal.invalid) {
          const authored = authorMessageFor(messages.get(entry.field), entry.constraint);
          next = withRejection(
            next,
            entry.field,
            snap.values[entry.field],
            authored ?? defaultAnswerMessage(entry, t("answer.invalid")),
          );
        }
        return next;
      });
    },
    [updateRejected],
  );

  const doSubmit = useCallback(async (): Promise<RoundTrip> => {
    try {
      const res = await fetch(`${basePath}/s/${encodeURIComponent(sessionId)}/submit`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      if (res.ok) {
        const body = (await res.json()) as { redirect?: string };
        leavingRef.current = true;
        window.location.assign(body.redirect ?? `${basePath}/done`);
        return "leaving";
      }
      if (res.status === 422) {
        noteSuccess({ kind: "submitRefused" });
        const refusal = readSubmitRefusal(errorDetailsOf(await readJsonSafely(res)));
        const here = snapshotRef.current;
        const target = refusalTarget(here.steps, refusal, {
          cursor: here.progress.stepIndex,
          viewOffset: renderedViewOffset(here.view, here.rosters),
        });
        // `default` has no cursor to ask for, which is how the API is asked for the
        // first incomplete view, exactly as the no-JS route asks.
        if (target.kind !== "current") {
          const to = target.kind === "view" ? target.cursor : "current";
          if ((await doNavigate(to)) === "failed") {
            reportFailure({ kind: "advance" });
            return "ok";
          }
        }
        // After the move, never before it: a navigation reports its own success, and
        // that retires a count refusal as stale (ADR-42).
        updateCountRefused(() => refusal.countRefused);
        setCountGroupId(refusal.countGroupId);
        setSubmitMissing(refusal.missing);
        setSubmitComparisons(refusal.comparisons);
        forgetMissing(refusal.missing);
        showRefusedFields(refusal);
        requestSummary();
        return "ok";
      }
      if ((await readRefusal(res)) === "reload") {
        reloadFlow();
        return "leaving";
      }
      return "failed";
    } catch {
      return "failed";
    }
  }, [sessionId]);

  const doNavigate = useCallback(
    async (target: number | "current"): Promise<RoundTrip> => {
      try {
        const query = target === "current" ? "" : `?step=${encodeURIComponent(String(target))}`;
        const res = await fetch(`${basePath}/s/${encodeURIComponent(sessionId)}/step${query}`);
        if (res.status === 200) {
          const next = (await res.json()) as StepResponse;
          // Navigation lands focus on the new step's heading, so no per-question
          // recovery is requested.
          focusedAtUpdateRef.current = undefined;
          snapshotRef.current = next;
          setValues((prev) => ({ ...prev, ...next.values }));
          lastPostedRef.current = withServerHeld(lastPostedRef.current, next.values);
          confirmedRef.current = withServerHeld(confirmedRef.current, next.values);
          setSnapshot(next);
          noteSuccess({ kind: "navigation" });
          return "ok";
        }
        if ((await readRefusal(res)) === "reload") {
          reloadFlow();
          return "leaving";
        }
        return "failed";
      } catch {
        return "failed";
      }
    },
    [sessionId],
  );

  /**
   * The press is queued the moment it lands, whatever is saving, so it is never lost;
   * and while one intent is pending a second press is refused here, so a double click
   * advances one step and a Submit posts once.
   */
  const runIntent = useCallback((intent: () => Promise<void>): boolean => {
    if (intentRef.current || leavingRef.current) return false;
    intentRef.current = true;
    setIntentPending(true);
    queueRef.current = queueRef.current.then(async () => {
      try {
        if (!leavingRef.current) await intent();
      } finally {
        if (!leavingRef.current) {
          intentRef.current = false;
          setIntentPending(false);
        }
      }
    });
    return true;
  }, []);

  /**
   * The Continue gate, for the button and for the browser's Forward alike. Forward never
   * submits and never re-reads the last view: it only ever moves one view on.
   */
  const advance = useCallback(
    async (source: "button" | "history"): Promise<boolean> => {
      if (!(await resendOwed())) return false;
      const snap = snapshotRef.current;
      const index = snap.progress.stepIndex;
      const total = snap.progress.totalVisibleSteps;
      const stepQuestions = new Set(snap.flowState.visibleQuestions);
      const stepMissing = snap.flowState.missingRequired.filter((q) => stepQuestions.has(q));
      const refusals = refusalsOnStep(
        visibleErrors(rejectedRef.current, valuesRef.current),
        snap.flowState.visibleQuestions,
      );
      if (stepMissing.length > 0 || Object.keys(refusals).length > 0) {
        requestSummary();
        return false;
      }

      if (index >= total - 1) {
        if (source === "history") return false;
        if (snap.flowState.readyToSubmit) {
          if ((await doSubmit()) === "failed") reportFailure({ kind: "advance" });
          return false;
        }
        const read = await doNavigate("current");
        if (read === "failed") reportFailure({ kind: "advance" });
        if (read === "ok") requestSummary();
        return false;
      }
      setShowSummary(false);
      const moved = await doNavigate(index + 1);
      if (moved === "failed") reportFailure({ kind: "advance" });
      return moved === "ok";
    },
    [doNavigate, doSubmit, resendOwed],
  );

  const attemptAdvance = useCallback((): void => {
    runIntent(async () => {
      await advance("button");
    });
  }, [advance, runIntent]);

  const goBack = useCallback((): void => {
    runIntent(async () => {
      if (!(await resendOwed())) return;
      const index = snapshotRef.current.progress.stepIndex;
      if (index <= 0) return;
      setShowSummary(false);
      if ((await doNavigate(index - 1)) === "failed") reportFailure({ kind: "back" });
    });
  }, [doNavigate, resendOwed]);

  /** A rail link: a cursor the API computed, taken through the same guard as Back. */
  const jumpTo = useCallback(
    (cursor: number): void => {
      runIntent(async () => {
        if (!(await resendOwed())) return;
        setShowSummary(false);
        if ((await doNavigate(cursor)) === "failed") reportFailure({ kind: "jump", cursor });
      });
    },
    [doNavigate, resendOwed],
  );

  // The view the current history entry names, and where that entry sits. A move the flow
  // makes itself pushes an entry; a move the browser made and the flow refused is undone,
  // so the stack keeps one entry per view reached and the press can be tried again.
  const shownRef = useRef(initial.progress.stepIndex);
  const entryRef = useRef<number | undefined>(undefined);
  const traversingRef = useRef(false);
  const shownIndex = snapshot.progress.stepIndex;

  useEffect(() => {
    const cursor = shownRef.current;
    const position = entryPosition(window.history.state) ?? 0;
    entryRef.current = position;
    const named = entryCursor(undefined, window.location.href);
    const address =
      named === undefined || named === cursor
        ? undefined
        : viewAddress(basePath, sessionId, cursor);
    window.history.replaceState(viewState(cursor, position), "", address);
  }, [basePath, sessionId]);

  useEffect(() => {
    if (shownIndex === shownRef.current) return;
    shownRef.current = shownIndex;
    const address = viewAddress(basePath, sessionId, shownIndex);
    if (traversingRef.current) {
      traversingRef.current = false;
      window.history.replaceState(viewState(shownIndex, entryRef.current ?? 0), "", address);
    } else {
      const position = (entryRef.current ?? 0) + 1;
      entryRef.current = position;
      window.history.pushState(viewState(shownIndex, position), "", address);
    }
  }, [shownIndex, basePath, sessionId]);

  // Browser Back takes the flow's own Back to the entry's view; Forward takes the Continue
  // gate. The undo lands on the entry that names the view on screen, so its own popstate
  // is a traversal to nowhere and runs no check.
  useEffect(() => {
    const undo = (shownAt: number | undefined, direction: "back" | "forward"): void => {
      const distance = undoDistance(shownAt, entryRef.current, direction);
      if (distance !== 0) window.history.go(distance);
    };
    const onPopState = (event: PopStateEvent): void => {
      const shown = shownRef.current;
      const shownAt = entryRef.current;
      entryRef.current = entryPosition(event.state);
      const target = entryCursor(event.state, window.location.href);
      const direction = traversal(shown, target);
      if (direction === "none" || target === undefined) return;
      // A press commits the focused field's edit by taking focus from it; the browser's
      // buttons take none, so the edit is committed here, ahead of the move in the queue.
      const active = document.activeElement;
      if (active instanceof HTMLElement && fieldsRef.current?.contains(active)) active.blur();
      const accepted = runIntent(async () => {
        traversingRef.current = true;
        let moved = false;
        if (direction === "forward") {
          moved = await advance("history");
        } else if (await resendOwed()) {
          setShowSummary(false);
          const result = await doNavigate(target);
          if (result === "failed") reportFailure({ kind: "jump", cursor: target });
          moved = result === "ok";
        }
        if (!moved || snapshotRef.current.progress.stepIndex === shown) {
          traversingRef.current = false;
          undo(shownAt, direction);
        }
      });
      if (!accepted) undo(shownAt, direction);
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
    };
  }, [advance, doNavigate, resendOwed, runIntent]);

  /**
   * An answer is re-committed from the value on screen through the ordinary funnel, so
   * the dedupe and rollback rules apply as they do to any commit; a navigation re-runs
   * the press through the same guard as the button.
   */
  const retryFailure = useCallback((): void => {
    const op = failure?.op;
    if (op === undefined) return;
    updateFailure(() => undefined);
    switch (op.kind) {
      case "answer": {
        const value = valuesRef.current[op.questionId];
        if (value === undefined && !holdsAnswer(lastPostedRef.current, op.questionId)) return;
        postAnswer(op.questionId, value);
        return;
      }
      case "advance":
        attemptAdvance();
        return;
      case "back":
        goBack();
        return;
      case "jump":
        jumpTo(op.cursor);
        return;
      case "refresh":
        runIntent(async () => {
          const at = snapshotRef.current.progress.stepIndex;
          if ((await doNavigate(at)) === "failed") reportFailure({ kind: "refresh" });
        });
        return;
    }
  }, [
    failure,
    postAnswer,
    attemptAdvance,
    goBack,
    jumpTo,
    runIntent,
    doNavigate,
    reportFailure,
    updateFailure,
  ]);

  const stepIndex = snapshot.progress.stepIndex;
  const total = snapshot.progress.totalVisibleSteps;
  const isFirstStep = stepIndex <= 0;
  const isFinalStep = stepIndex >= total - 1;
  const chrome = useMemo(
    () =>
      stepChrome(snapshot, rosters, { stepHref: stepHref(basePath, sessionId), onJump: jumpTo }),
    [snapshot, rosters, basePath, sessionId, jumpTo],
  );
  const { progress } = chrome;
  const heading = stepHeading(snapshot.step as unknown as A2UIStepDocument | null);
  const pageTitle = stepTitle(heading, progress);
  const primaryLabel = isFinalStep ? t("action.submit") : t("action.continue");
  // Absent rather than `false` when nothing is pending, so the markup is unchanged then.
  const pendingAttr = intentPending ? true : undefined;

  const stepVisibleQuestions = snapshot.flowState.visibleQuestions;
  // Resolved here rather than where the refusal arrived: the message rides on the
  // expanded document, which names a group's instances apart (ADR-47).
  const comparisonErrors = comparisonFieldErrors(expandedStep, submitComparisons);
  const stepRefusals = refusalsOnStep({ ...errors, ...comparisonErrors }, stepVisibleQuestions);
  // `missingOnStep` narrows to the rendered view, so a field the sweep named on another
  // step or another instance drops out here rather than being reported where it is not.
  const missingReported = [...new Set([...snapshot.flowState.missingRequired, ...submitMissing])];
  const missingShown = showSummary
    ? missingOnStep(missingReported, stepVisibleQuestions, stepRefusals)
    : [];
  const summaryEntries = showSummary
    ? stepSummaryEntries(expandedStep, stepRefusals, missingShown, stepVisibleQuestions)
    : [];
  // The field carries the summary's message too, as on the no-JS path (WCAG 3.3.1).
  const fieldErrors: A2UIErrors = {
    ...errors,
    ...comparisonErrors,
    ...(missingShown.length === 0 ? {} : requiredFieldErrors(expandedStep, missingShown)),
  };
  const summaryCountRef = useRef(0);
  summaryCountRef.current = summaryEntries.length;

  // The SSR first paint needs neither announcement nor focus move, so the diff against
  // `prevFlowRef` is empty on mount and this becomes active from the first action.
  useEffect(() => {
    const container = fieldsRef.current;
    const previous = prevFlowRef.current;
    const next = flowViewOf(snapshot);
    const delta = diffFlow(previous, next);
    prevFlowRef.current = next;

    const ready = snapshot.flowState.readyToSubmit;
    const becameReady = previous !== undefined && !prevReadyRef.current && ready;
    prevReadyRef.current = ready;
    const totalChanged = prevTotalRef.current !== progress.total;
    prevTotalRef.current = progress.total;

    setAnnouncement(
      announcementText(delta, becameReady, progress, progress.label ?? heading, totalChanged),
    );

    // A different step lands focus at its heading, so keyboard and screen-reader users
    // start at the top of it. A refusal's landing then moves it on to the error summary,
    // whose own effect runs after this one (WCAG 3.3.1).
    if (delta.stepChanged && previous !== undefined) {
      const heading = container?.querySelector<HTMLElement>("h1, h2");
      if (heading) {
        heading.tabIndex = -1;
        heading.focus();
      }
      focusedAtUpdateRef.current = undefined;
      return;
    }

    const focused = focusedAtUpdateRef.current;
    focusedAtUpdateRef.current = undefined;
    if (focused === undefined) return;
    recoverFocus({
      container,
      focused,
      delta,
      previousVisible: previous?.visibleQuestions ?? [],
      nextVisible: new Set(next.visibleQuestions),
    });
  }, [snapshot]);

  // Before paint, so the header never shows one step's count over the next step's fields.
  useLayoutEffect(() => {
    onChrome(chrome);
  }, [onChrome, chrome]);

  // The server set the first title (`generateMetadata`); a step reached without a page
  // load has only this.
  useEffect(() => {
    if (titleBrand !== undefined) document.title = documentTitle(pageTitle, titleBrand);
  }, [pageTitle, titleBrand]);

  // Keyed on the press alone (WCAG 3.3.1): the entries change as the respondent corrects
  // fields, and moving focus on that would pull them out of the field they are in.
  useEffect(() => {
    if (summaryRequest === 0) return;
    if (summaryCountRef.current > 0) {
      // Scrolled to the top of the page first: the summary sits above the fields, and
      // `focus()` alone scrolls no further than its own bottom edge, which leaves the
      // step indicator above it half off the screen.
      window.scrollTo({ top: 0 });
      errorSummaryRef.current?.focus({ preventScroll: true });
      return;
    }
    // A count refusal has no summary entry to land on, so the notice is the landing, and
    // the block it shares with the buttons is what gets scrolled: the notice alone would
    // push Submit off a phone's screen.
    if (countRefusedRef.current) {
      countNoticeRef.current?.focus({ preventScroll: true });
      actionsRef.current?.scrollIntoView({ block: "end" });
    }
  }, [summaryRequest]);

  /**
   * Separate from the flow-diff effect above because a roster change is not a flow
   * change, and run after the render because the heading of an instance added a moment
   * ago is not in the DOM until this projection has painted (Q11).
   */
  useEffect(() => {
    if (pendingFocus === undefined) return;
    setPendingFocus(undefined);
    if (pendingFocus.kind === "primary") {
      primaryRef.current?.focus();
      return;
    }
    const container = fieldsRef.current;
    const target = container?.querySelector<HTMLElement>(`[id="${cssEscape(pendingFocus.id)}"]`);
    target?.focus();
  }, [pendingFocus, snapshot]);

  const focusMissingField = useCallback(
    (questionId: string) => (event: MouseEvent<HTMLAnchorElement>) => {
      event.preventDefault();
      if (fieldsRef.current) focusQuestion(fieldsRef.current, questionId);
    },
    [],
  );

  return (
    <>
      {/* Mounted on the controlled flow rather than in the shell, which is already live
          under `NativeStep`: a marker there would be stamped during the very window the
          e2e wait exists to close. */}
      <HydrationMarker />
      <div className="flex flex-col gap-6">
        {/* Always present so screen readers register it; visually hidden because the
            change it announces is already on screen. */}
        <div aria-live="polite" className="sr-only" data-testid="flow-announcer">
          {announcement}
        </div>

        {summaryEntries.length > 0 ? (
          <div
            ref={errorSummaryRef}
            role="alert"
            tabIndex={-1}
            aria-labelledby="error-summary-title"
            data-testid="error-summary"
            className="rounded-(--radius-card) border border-(--color-danger) bg-(--color-danger-subtle) p-4 outline-none"
          >
            <p id="error-summary-title" className="text-sm font-medium text-(--color-danger-fg)">
              {t("errorSummary.title")}
            </p>
            <ul className="mt-2 flex flex-col gap-1">
              {summaryEntries.map((entry) => (
                <li key={entry.questionId}>
                  <a
                    href={`#${entry.questionId}`}
                    onClick={focusMissingField(entry.questionId)}
                    className="text-sm text-(--color-danger-fg) underline"
                  >
                    {entry.message}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {snapshot.step !== null ? (
          <div ref={fieldsRef} {...formLanguage}>
            <A2UIStepRenderer
              document={documentForVisible(
                expandedStep as A2UIStepDocument,
                snapshot.flowState.visibleQuestions,
              )}
              values={values}
              errors={fieldErrors}
              onChange={handleChange}
              onBlur={handleBlur}
              repeat={{
                rosters,
                ...(view !== undefined ? { view } : {}),
                visible: new Set(snapshot.flowState.visibleQuestions),
                onAdd: addInstance,
                onRemove: removeInstance,
                ...(rosterStatus !== undefined ? { status: rosterStatus } : {}),
                ...(busyGroup !== undefined ? { busyGroupId: busyGroup } : {}),
              }}
              // Feeds react-aria's `I18nProvider`, so it decides the date field's
              // segment order. The no-JS view passes the same tag, so the order does not
              // change at hydration.
              locale={locale}
              today={snapshot.today}
              specVersion={snapshot.a2uiSpecVersion}
              messages={RENDERER_MESSAGES}
            />
          </div>
        ) : (
          <p className="text-sm leading-relaxed text-(--color-text-muted)">
            {t("flow.submitReady")}
          </p>
        )}

        {/* One block, so a notice and the button it is about are scrolled into view
            together rather than the notice pushing the button off a phone's screen. */}
        <div ref={actionsRef} className="flex flex-col gap-6">
          {/* Beside the actions that caused them rather than at the top of the card: on a
              phone the top of the card is usually scrolled away from the button the
              respondent just pressed, so a notice there was announced and never seen. */}
          <ActionNotices
            failure={failure}
            countRefused={countRefused}
            countGroup={groupLabel(
              snapshot.step as unknown as A2UIStepDocument | null,
              countGroupId,
            )}
            countRef={countNoticeRef}
            onRetry={retryFailure}
          />

          {/* `aria-disabled` and not `disabled`: a disabled button swallows the click that
              lands while the blur's post is in flight, which is the first click after
              typing. The press is queued instead, and `runIntent` refuses a second. */}
          <div className="flex items-center justify-between gap-3 pt-2">
            {isFirstStep ? (
              // A spacer, so the primary action stays right-aligned without Back.
              <span aria-hidden="true" />
            ) : (
              <button
                type="button"
                className={buttonClass("secondary")}
                onClick={goBack}
                aria-disabled={pendingAttr}
                data-testid="back-action"
              >
                {t("action.back")}
              </button>
            )}
            <button
              ref={primaryRef}
              type="button"
              className={buttonClass("primary")}
              onClick={attemptAdvance}
              aria-disabled={pendingAttr}
              data-testid="primary-action"
            >
              {primaryLabel}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
