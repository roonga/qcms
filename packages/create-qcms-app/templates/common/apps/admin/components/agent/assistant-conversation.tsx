"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

import { AssistMark } from "@/components/forms/assist-mark";
import { AssistMarkdown } from "@/components/forms/assist-markdown";
import { quoteRepeatsReply, REASON_CHARS } from "@/lib/agent/reason";
import { nextDraftSaved, type BuilderAssistSnapshot } from "@/lib/agent/builder-assist-bridge";
import { turnFacts } from "@/lib/agent/builder-facts";
import { builderFacts } from "@/lib/agent/builder-facts-store";
import {
  CONVERSATION_TURN_CAP,
  isProseTurn,
  postedTurns,
  waitingProposalTurns,
  type AgentTurnRecord,
  type ConversationHandle,
  type WaitingProposalTurn,
} from "@/lib/agent/conversation";
import { screenIdentity, type ConversationScreen } from "@/lib/agent/screens";
import { cappedKeptCards, keepsCard } from "@/lib/agent/kept-cards";
import {
  actionResultTurn,
  canConfirm,
  cancelCard,
  dismissReveal,
  expireCard,
  firstPendingStep,
  initialCard,
  requestStop,
  showsMarker,
  startRun,
  type AgentCardView,
} from "@/lib/agent/plan-state";
import {
  monotonicNow,
  remainingWindowMs,
  startedWindow,
  useExpiryTick,
  type ProposalWindow,
} from "@/lib/agent/proposal-window";
import type { HeldProposalWire, HeldState } from "@/lib/agent/held-proposal";
import { followUps } from "@/lib/agent/follow-ups";
import { pinsDecision } from "@/lib/agent/pinned-confirm";
import { runPlan } from "@/lib/agent/runner";
import {
  displayText,
  planNames,
  stepTitle,
  typedConfirmation,
  typedInputField,
} from "@/lib/agent/card-copy";
import { useProposalSeam } from "@/lib/agent/waiting";
import { errorForResponse, messageForError, type AssistError } from "@/lib/forms/assist-errors";
import {
  readAssistEvents,
  type AgentProposal,
  type AssistEvent,
  type BuilderEdits,
} from "@/lib/forms/assist-stream";

import { useOperatorZone } from "@/components/operator-time";

import { ActionCard } from "./action-card";
import { runStepAction } from "./step-actions";
import { useSubjectTitles } from "./subject-titles";

/* Room for the card's own flattener to cut on a word boundary: a hard cut here would strand a
   half word no later pass could repair. The card quotes REASON_CHARS of what this keeps. */
const REASON_SOURCE_CHARS = 4 * REASON_CHARS;

/**
 * The day on this browser's own clock, as the turn context wants it. The assistant writes
 * dates the screen also writes, and the screen reads them in the viewer's zone.
 */
export function viewerDay(now: Date): string {
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/* The builder holds the open draft's title, so a card about that form can name it. */
function builderNames(
  builder: BuilderAssistSnapshot | undefined,
): ReadonlyMap<string, string> | undefined {
  const draft = builder?.draft;
  if (draft === undefined) return undefined;
  const known = new Map<string, string>();
  const title = displayText(draft.title);
  if (title !== undefined) known.set(draft.formId, title);
  // The library it read names the questions too, so a card about them does not wait on a lookup.
  const library = builder?.library;
  for (const question of library?.ok === true ? library.data : []) {
    const label = displayText(question.label ?? undefined);
    if (label !== undefined) known.set(question.questionId, label);
  }
  return known.size === 0 ? undefined : known;
}

function handOffFields(args: Readonly<Record<string, unknown>>): Readonly<Record<string, string>> {
  const fields: Record<string, string> = {};
  for (const [name, value] of Object.entries(args)) {
    if (typeof value === "string") fields[name] = value;
    else if (typeof value === "number" || typeof value === "boolean") fields[name] = String(value);
  }
  return fields;
}

/** The builder's half of a turn, which the dock never receives: card-less edits and the wizard. */
export interface BuilderTurnHooks {
  /** Applies one turn's edits in order, resolving once every save has settled. */
  readonly applyEdits: (edits: BuilderEdits) => Promise<void>;
  readonly renderEdits: (turnId: string) => ReactNode;
  readonly openWizard: (returnTo: string) => void;
  readonly onFormCreated?: (formId: string) => void;
  /** A turn held its library steps for the preview: it replaces whatever was held before. */
  readonly onHeld?: (held: HeldState) => void;
  /** The held proposal each turn carries back, so the model reads what is proposed. */
  readonly proposed?: () => HeldProposalWire | undefined;
  /** The proposed questions as a card in the conversation, after the last turn. */
  readonly renderHeld?: () => ReactNode;
  /** What the held proposal reports once nothing is proposed, above the composer. */
  readonly renderBar?: () => ReactNode;
  /** Hands the builder a way to put a card up that no turn proposed: the held proposal's own. */
  readonly bindPresenter?: (present: CardPresenter | undefined) => void;
  /** The proposal on the open card while it waits for Confirm, else `undefined`. */
  readonly onWaiting?: (proposal: AgentProposal | undefined) => void;
}

/** A card the builder puts up itself, and what it hears back about it. */
export interface PresentedCard {
  /** Once the run settles, this may answer with draft edits to save, shown with their own Undo. */
  readonly onSettled: (settled: AgentCardView) => Promise<BuilderEdits | undefined>;
  /** The card left without running: the person cancelled it, or it expired or was replaced. */
  readonly onClosed?: (how: "cancelled" | "lapsed") => void;
  /**
   * The press that asked for the card was the person's Confirm on the same steps, so it runs at
   * once through the card's own Confirm path. A card that asks for typed input never does.
   */
  readonly confirmed?: boolean;
}

/** Puts a card up as a turn's `plan` event would: opened in its dialog, or run when confirmed. */
export type CardPresenter = (proposal: AgentProposal, presented: PresentedCard) => void;

function createdFormId(plan: AgentProposal, settled: AgentCardView): string | undefined {
  const at = plan.steps.findIndex((step) => step.kind === "form.create");
  const step = at < 0 ? undefined : settled.steps[at];
  const formId = step?.state === "done" ? step.result?.["formId"] : undefined;
  return typeof formId === "string" && formId !== "" ? formId : undefined;
}

function continuesAfterAccept(plan: AgentProposal): boolean {
  return plan.steps.some((step) => step.kind === "apply-draft");
}

function ranCleanly(settled: AgentCardView): boolean {
  return settled.steps.length > 0 && settled.steps.every((step) => step.state === "done");
}

interface OneCard {
  readonly proposal: AgentProposal;
  readonly card: AgentCardView;
}

/* `kept` are the cards the conversation holds above the live one: a card the person confirmed stays
   as the record of that act, and a one-time value the next proposal swept away could not be shown
   again, so the card holding one stays too. */
interface CardsView {
  readonly open: OneCard | undefined;
  readonly kept: readonly OneCard[];
}

const NO_CARDS: CardsView = { open: undefined, kept: [] };

interface CardReason {
  readonly proposalId: string;
  readonly text: string;
  /** The reply above the card is this same text and nothing more. */
  readonly repeatsReply: boolean;
}

function noop(): void {
  return undefined;
}

/* Fractional line heights leave a pixel or two at the foot of a list that is scrolled all the way
   down, so "at the bottom" is a band rather than an equality. */
const BOTTOM_SLACK_PX = 16;

import {
  applyTurnEvent,
  EMPTY_TURN,
  finishTurn,
  lastTextSegment,
  runningStep,
  turnText,
  type AssistantTurnView,
  type StepState,
  type TurnSegment,
  type TurnStep,
  wasRetried,
} from "@/lib/forms/assist-turn";
import { t, type MessageKey } from "@/lib/i18n/en";

/** The one screen whose turns carry the builder preview's facts. */
const BUILDER_SCREEN = "/forms/[formId]/build";

/* Send screen and route identifiers, never context contents; the API computes accessible context under the
   caller's grants. The builder preview's facts are the one exception: ids, enums and numbers only the browser
   measures, sent on a builder turn. */
export function AssistantConversation({
  screen,
  environment,
  conversation,
  builder,
  composerRef,
  onWorkingChange,
  onAnnounce,
  turnHooks,
  emptyText,
}: {
  readonly screen: ConversationScreen | undefined;
  readonly environment: string;
  readonly conversation: ConversationHandle;
  readonly builder: BuilderAssistSnapshot | undefined;
  readonly composerRef: RefObject<HTMLTextAreaElement | null>;
  readonly onWorkingChange: (working: boolean) => void;
  readonly onAnnounce: (message: string) => void;
  readonly turnHooks?: BuilderTurnHooks;
  /** What an empty conversation invites on this surface; the dock's own line is the default. */
  readonly emptyText?: string;
}) {
  const writable = builder !== undefined && builder.canPropose ? builder : undefined;
  return (
    <ScreenConversation
      key={writable === undefined ? "screen" : "builder"}
      screen={screen}
      environment={environment}
      conversation={conversation}
      builder={writable}
      composerRef={composerRef}
      onWorkingChange={onWorkingChange}
      onAnnounce={onAnnounce}
      turnHooks={turnHooks}
      emptyText={emptyText}
    />
  );
}

function ScreenConversation({
  screen,
  environment,
  conversation,
  builder,
  composerRef,
  onWorkingChange,
  onAnnounce,
  turnHooks,
  emptyText,
}: {
  readonly screen: ConversationScreen | undefined;
  readonly environment: string;
  readonly conversation: ConversationHandle;
  readonly builder: BuilderAssistSnapshot | undefined;
  readonly composerRef: RefObject<HTMLTextAreaElement | null>;
  readonly onWorkingChange: (working: boolean) => void;
  readonly onAnnounce: (message: string) => void;
  readonly turnHooks: BuilderTurnHooks | undefined;
  readonly emptyText: string | undefined;
}) {
  const [value, setValue] = useState("");
  const [shown, setShown] = useState<readonly ShownTurn[]>(() => restored(conversation.turns));
  const [live, setLive] = useState<AssistantTurnView | undefined>(undefined);
  const [failure, setFailure] = useState<AssistError | undefined>(undefined);
  // Whether the reader has scrolled up from the newest turn, which is when the way back is offered.
  const [awayFromNewest, setAwayFromNewest] = useState(false);
  // The plan that last ran cleanly, until the person asks for something else.
  const [ranPlan, setRanPlan] = useState<AgentProposal | undefined>(undefined);
  // Held with the card it was written for: a card arriving mid-turn has no reason of its own yet,
  // and the one before it is not its reason.
  const [reason, setReason] = useState<CardReason | undefined>(undefined);
  const [cards, setCards] = useState<CardsView>(NO_CARDS);
  const cardsRef = useRef<CardsView>(NO_CARDS);
  const proposal = cards.open?.proposal;
  const card = cards.open?.card;
  const presented = useRef(new Map<string, PresentedCard>());
  const [opensDialog, setOpensDialog] = useState<string | undefined>(undefined);
  const abortRef = useRef<AbortController | null>(null);
  const stoppedRef = useRef(false);
  const windowRef = useRef<ProposalWindow>({ startedAt: 0, totalMs: 0 });
  const seam = useProposalSeam();
  const publish = seam?.publish;
  const requestHandOff = seam?.requestHandOff;
  const cardId = useId();
  const turnsRef = useRef<HTMLOListElement>(null);
  const openCardRef = useRef<HTMLLIElement>(null);
  const followsNewest = useRef(true);
  // Where this component last put the list. A scroll event that finds it still there is the
  // echo of that move, not the reader's: content that grew in between must not read as leaving.
  const placedAt = useRef(-1);
  // The newest thing is at the foot, a card's Confirm included, so following means the foot.
  const reveal = useCallback((): void => {
    const list = turnsRef.current;
    if (list === null) return;
    list.scrollTop = list.scrollHeight;
    placedAt.current = list.scrollTop;
  }, []);
  // One module reads the operator's zone, and the turn context carries what it reports, so a
  // date the model works out is the one their screen writes.
  const zone = useOperatorZone();
  // Layout, so it is measured rather than assumed: a card taller than the panel keeps its own
  // Confirm below the fold, and the panel pins one at its foot.
  const [boxes, setBoxes] = useState({ cardHeight: 0, viewHeight: 0 });
  const known = useMemo(() => builderNames(builder), [builder]);
  const names = useSubjectTitles(proposal, known);

  // A reader who has scrolled back through the conversation keeps their place; everyone else is held
  // at the newest turn as it streams, which is otherwise written below the fold.
  useEffect(() => {
    const list = turnsRef.current;
    if (list === null || !followsNewest.current) return;
    reveal();
  }, [cards, live, shown, reveal]);

  // An arriving card brings its decision into view, and this effect is declared last so it
  // decides where the card leaves the panel. Followed again until the reader scrolls away: a
  // card settles taller than it first rendered, and grows again as its steps run.
  useEffect(() => {
    const list = turnsRef.current;
    const item = openCardRef.current;
    if (list === null || item === null) return;
    followsNewest.current = true;
    reveal();
    const measure = (): void => {
      setBoxes({ cardHeight: item.offsetHeight, viewHeight: list.clientHeight });
    };
    measure();
    const observer = new ResizeObserver(() => {
      if (followsNewest.current) reveal();
      measure();
    });
    observer.observe(item);
    observer.observe(list);
    return () => {
      observer.disconnect();
    };
  }, [cards.open?.proposal.proposalId, reveal]);

  // The pinned pair stands in for the card's own Confirm only while that one is out of view;
  // both on screen at once reads as two decisions.
  const [ownDecisionSeen, setOwnDecisionSeen] = useState(false);
  useEffect(() => {
    const list = turnsRef.current;
    const foot = openCardRef.current?.querySelector(".qcms-acard__foot");
    if (list === null || foot == null || typeof IntersectionObserver === "undefined") {
      setOwnDecisionSeen(false);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        setOwnDecisionSeen(entries.some((entry) => entry.isIntersecting));
      },
      { root: list, threshold: 0.6 },
    );
    observer.observe(foot);
    return () => {
      observer.disconnect();
    };
  }, [cards.open?.proposal.proposalId, card?.state]);

  const onWaiting = turnHooks?.onWaiting;
  useEffect(() => {
    if (onWaiting === undefined) return undefined;
    onWaiting(card?.state === "proposed" ? proposal : undefined);
    return () => {
      onWaiting(undefined);
    };
  }, [card?.state, onWaiting, proposal]);

  useEffect(() => {
    if (publish === undefined) return;
    if (proposal === undefined || card === undefined || !showsMarker(card)) {
      publish(undefined);
      return;
    }
    const step = proposal.steps[firstPendingStep(card) ?? 0];
    if (step === undefined) {
      publish(undefined);
      return;
    }
    const control = step.card.headingControl;
    publish({
      cardId,
      summary: stepTitle(step, {}, proposal.steps, planNames(proposal)),
      ...(control === undefined ? {} : { control }),
    });
  }, [card, cardId, proposal, publish]);

  /* An arriving proposal settles the card it replaces, so that decision reads the cards as the running
     stream left them: the render a turn started in still holds the card from before it. */
  const changeCards = useCallback((next: (current: CardsView) => CardsView): void => {
    cardsRef.current = next(cardsRef.current);
    setCards(cardsRef.current);
  }, []);

  /* A run outlives the card it belongs to: a proposal arriving mid-run moves that card above the
     new one, and an update addressed to the open slot instead would overwrite the arriving card. */
  const showCardOf = useCallback(
    (proposalId: string, next: AgentCardView) => {
      changeCards((current) => {
        if (current.open?.proposal.proposalId === proposalId) {
          return { ...current, open: { ...current.open, card: next } };
        }
        if (!current.kept.some((entry) => entry.proposal.proposalId === proposalId)) return current;
        return {
          ...current,
          kept: current.kept.map((entry) =>
            entry.proposal.proposalId === proposalId ? { ...entry, card: next } : entry,
          ),
        };
      });
    },
    [changeCards],
  );

  const dismissOpenReveal = useCallback(
    (index: number) => {
      changeCards((current) =>
        current.open === undefined
          ? current
          : {
              ...current,
              open: { ...current.open, card: dismissReveal(current.open.card, index) },
            },
      );
    },
    [changeCards],
  );

  const dismissKeptReveal = useCallback(
    (proposalId: string, index: number) => {
      changeCards((current) => ({
        ...current,
        kept: current.kept
          .map((entry) =>
            entry.proposal.proposalId === proposalId
              ? { ...entry, card: dismissReveal(entry.card, index) }
              : entry,
          )
          .filter((entry) => keepsCard(entry.card)),
      }));
    },
    [changeCards],
  );

  const closePresented = useCallback((proposalId: string, how: "cancelled" | "lapsed"): void => {
    const entry = presented.current.get(proposalId);
    if (entry === undefined) return;
    presented.current.delete(proposalId);
    entry.onClosed?.(how);
  }, []);

  const onExpire = useCallback(() => {
    const open = cardsRef.current.open?.proposal.proposalId;
    if (open !== undefined) closePresented(open, "lapsed");
    changeCards((current) =>
      current.open === undefined
        ? current
        : { ...current, open: { ...current.open, card: expireCard(current.open.card) } },
    );
  }, [changeCards, closePresented]);
  const waiting = card?.state === "proposed";
  useExpiryTick(windowRef.current, waiting, onExpire);

  const where = screenIdentity(screen);
  const boundTo = useRef<{ readonly where: string; readonly environment: string } | undefined>(
    undefined,
  );

  // A card is an act on one screen in one environment, and the server binds its token to
  // both, so leaving either is a Confirm the user can no longer mean.
  useEffect(() => {
    const origin = boundTo.current;
    if (!waiting || origin === undefined) return;
    if (origin.where === where && origin.environment === environment) return;
    boundTo.current = undefined;
    onExpire();
    onAnnounce(t("agent.announce.cardExpired"));
  }, [environment, onAnnounce, onExpire, waiting, where]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    [],
  );

  const record = (plan: AgentProposal, settled: AgentCardView): void => {
    const turn = actionResultTurn(plan, settled);
    if (turn !== undefined) conversation.append([turn]);
  };

  const settle = (plan: AgentProposal, settled: AgentCardView): void => {
    showCardOf(plan.proposalId, settled);
    record(plan, settled);
  };

  const confirmCard = async (
    plan: AgentProposal,
    from: AgentCardView,
    typedInput?: string,
  ): Promise<void> => {
    // Subscribe before running: the accept's own save is the event being awaited.
    const saved = continuesAfterAccept(plan) ? nextDraftSaved() : undefined;
    const started = startRun(from);
    showCardOf(plan.proposalId, started);
    const settled = await runPlan({
      proposal: plan,
      card: started,
      runStep: runStepAction,
      onChange: (next) => {
        showCardOf(plan.proposalId, next);
      },
      onHandOff: (step, _index, args) => {
        const control = step.card.headingControl;
        if (control === undefined || requestHandOff === undefined) return;
        requestHandOff(control, handOffFields(args));
      },
      now: () => new Date(),
      ...(typedInput === undefined ? {} : { typedInput }),
      windowLeftMs: () => remainingWindowMs(windowRef.current, monotonicNow()),
    });
    settle(plan, settled);
    setRanPlan(ranCleanly(settled) ? plan : undefined);
    const created = createdFormId(plan, settled);
    if (created !== undefined) turnHooks?.onFormCreated?.(created);
    const after = presented.current.get(plan.proposalId);
    if (after !== undefined) {
      presented.current.delete(plan.proposalId);
      const edits = await after.onSettled(settled);
      if (edits !== undefined && edits.edits.length > 0) await settleBuilderTurn({ edits });
      return;
    }
    if (!ranCleanly(settled)) return;
    if (saved === undefined) {
      // The card the assistant said would follow this one: it gets the turn here, so the
      // person is not left holding a promise they have to ask for.
      if (plan.thenAnother !== true) return;
      followsNewest.current = true;
      await runTurn(undefined, undefined, []);
      return;
    }
    const token = await saved;
    if (token === undefined) return;
    followsNewest.current = true;
    await runTurn(undefined, token, []);
  };

  const postTurn = (
    on: ConversationScreen,
    signal: AbortSignal,
    savedDraft: string | undefined,
    waitingCard: readonly WaitingProposalTurn[],
  ): Promise<Response> => {
    const draftUpdatedAt = savedDraft ?? builder?.draftUpdatedAt;
    const sentAt = new Date();
    const proposed = turnHooks?.proposed?.();
    const facts =
      builder === undefined || on.screen !== BUILDER_SCREEN
        ? undefined
        : turnFacts(builderFacts(), on.params.formId);
    return fetch(builder?.endpoint ?? "/assist", {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal,
      body: JSON.stringify({
        ...(proposed === undefined ? {} : { proposed }),
        conversation: postedTurns(conversation.current(), waitingCard),
        screen: on.screen,
        params: on.params,
        conversationId: conversation.id,
        visitId: conversation.visitId,
        viewerToday: viewerDay(sentAt),
        viewerNow: sentAt.toISOString(),
        ...(zone === null ? {} : { viewerZone: zone }),
        ...(draftUpdatedAt === undefined ? {} : { clientState: draftUpdatedAt }),
        ...(facts === undefined ? {} : { builderFacts: facts }),
      }),
    });
  };

  const absorb = (event: AssistEvent, builderTurn: BuilderTurnEvents): void => {
    if (event.type === "edits") {
      builderTurn.edits = event;
      return;
    }
    if (event.type === "held-proposal") {
      builderTurn.held = event.held;
      return;
    }
    if (event.type === "open-wizard") {
      builderTurn.wizard = event.returnTo;
      return;
    }
    if (event.type === "plan") {
      openCard(event.proposal);
      return;
    }
    if (event.type === "tool-rejected") setFailure({ kind: "TOOL_REJECTED", tool: event.tool });
    if (event.type === "error") setFailure({ kind: event.code, message: event.message });
  };

  const openCard = (arriving: AgentProposal): void => {
    windowRef.current = startedWindow(arriving);
    boundTo.current = { where, environment };
    const replaced = cardsRef.current.open;
    // A card still waiting cannot be confirmed once this one takes its place, which is a cancellation
    // and is recorded as one rather than left as a card that disappeared.
    const abandoned =
      replaced !== undefined && replaced.card.state === "proposed"
        ? cancelCard(replaced.card, new Date().toISOString())
        : undefined;
    // A card the person confirmed keeps its outcome in the conversation, a run still in flight
    // keeps settling above the new card, and a card holding a reveal stays until the person says
    // otherwise, because nothing can produce it again.
    changeCards((current) => ({
      kept:
        current.open !== undefined && keepsCard(current.open.card)
          ? cappedKeptCards([...current.kept, current.open])
          : current.kept,
      open: { proposal: arriving, card: initialCard(arriving) },
    }));
    if (replaced !== undefined && abandoned !== undefined) {
      record(replaced.proposal, abandoned);
      closePresented(replaced.proposal.proposalId, "lapsed");
    }
    onAnnounce(t("agent.launcher.toReview"));
  };

  const cancelOpen = (plan: AgentProposal, from: AgentCardView): void => {
    settle(plan, cancelCard(from, new Date().toISOString()));
    closePresented(plan.proposalId, "cancelled");
  };

  // A card is placed once the reply that proposed it is in the list, so it follows that reply.
  const placeCard = (proposalId: string): void => {
    setShown((current) =>
      current.some((turn) => turn.role === "card" && turn.proposalId === proposalId)
        ? current
        : capped([...current, { role: "card", proposalId }]),
    );
  };

  const present: CardPresenter = (arriving, entry) => {
    presented.current.set(arriving.proposalId, entry);
    followsNewest.current = true;
    openCard(arriving);
    if (live === undefined) placeCard(arriving.proposalId);
    const asksForTyping =
      typedConfirmation(arriving.steps) !== undefined ||
      typedInputField(arriving.steps) !== undefined;
    if (entry.confirmed === true && !asksForTyping) {
      void confirmCard(arriving, initialCard(arriving));
      return;
    }
    setOpensDialog(arriving.proposalId);
  };
  const presentRef = useRef(present);
  useEffect(() => {
    presentRef.current = present;
  });
  const bindPresenter = turnHooks?.bindPresenter;
  useEffect(() => {
    if (bindPresenter === undefined) return undefined;
    bindPresenter((arriving, entry) => {
      presentRef.current(arriving, entry);
    });
    return () => {
      bindPresenter(undefined);
    };
  }, [bindPresenter]);

  // Every save settles before the wizard opens, so it reviews the draft the edits left.
  const settleBuilderTurn = async (builderTurn: BuilderTurnEvents): Promise<void> => {
    if (builderTurn.held !== undefined) turnHooks?.onHeld?.(builderTurn.held);
    const edits = builderTurn.edits;
    if (edits !== undefined && turnHooks !== undefined) {
      setShown((current) => capped([...current, { role: "edits", turnId: edits.turnId }]));
      await turnHooks.applyEdits(edits);
    }
    if (builderTurn.wizard !== undefined) turnHooks?.openWizard(builderTurn.wizard);
  };

  const runTurn = async (
    message: string | undefined,
    savedDraft: string | undefined,
    waitingCard: readonly WaitingProposalTurn[],
  ): Promise<void> => {
    if (screen === undefined || live !== undefined) return;
    // The reason leaves the foot with the next turn, so it stays in the conversation under the
    // message it left unanswered.
    if (failure !== undefined) {
      const content = messageForError(failure);
      setShown((current) => capped([...current, { role: "failed", content }]));
    }
    setFailure(undefined);
    if (message !== undefined) {
      setRanPlan(undefined);
      setShown((current) => capped([...current, { role: "user", content: message }]));
      conversation.append([{ role: "user", content: message }]);
    }
    let turn = EMPTY_TURN;
    setLive(turn);
    onWorkingChange(true);
    onAnnounce(t("agent.announce.working"));
    const controller = new AbortController();
    abortRef.current = controller;
    stoppedRef.current = false;
    const cardBefore = cardsRef.current.open?.proposal.proposalId;

    const builderTurn: BuilderTurnEvents = {};
    try {
      const response = await postTurn(screen, controller.signal, savedDraft, waitingCard);
      if (!response.ok || response.body === null) {
        const failed = await errorForResponse(response);
        setFailure(failed);
        onAnnounce(messageForError(failed));
        return;
      }
      for await (const event of readAssistEvents(response.body)) {
        turn = applyTurnEvent(turn, event);
        setLive(turn);
        absorb(event, builderTurn);
        const step = runningStep(turn);
        if (step !== undefined) onAnnounce(t(step.label));
      }
      const ended = finishTurn(turn);
      if (ended.segments.length > 0) {
        setShown((current) => capped([...current, { role: "assistant", view: ended }]));
      }
      const text = turnText(ended).trim();
      if (text !== "") conversation.append([{ role: "assistant", content: text }]);
      // The quote belongs to the turn that proposed the card and stays with it; a later
      // turn's prose is about something else and must not overwrite it.
      const arrived = cardsRef.current.open?.proposal.proposalId;
      if (arrived !== undefined && arrived !== cardBefore) {
        const source = lastTextSegment(ended).trim().slice(0, REASON_SOURCE_CHARS);
        setReason({
          proposalId: arrived,
          text: source,
          repeatsReply: quoteRepeatsReply(text, source, REASON_CHARS),
        });
        placeCard(arrived);
      }
      await settleBuilderTurn(builderTurn);
      onAnnounce(stoppedRef.current ? t("agent.announce.stopped") : t("agent.announce.done"));
    } catch {
      if (!stoppedRef.current) {
        setFailure((current) => current ?? { kind: "PROVIDER_ERROR" });
        onAnnounce(t("agent.announce.failed"));
      }
    } finally {
      abortRef.current = null;
      setLive(undefined);
      onWorkingChange(false);
    }
  };

  const send = async (): Promise<void> => {
    const message = value.trim();
    if (message === "" || screen === undefined || live !== undefined) return;
    setValue("");
    followsNewest.current = true;
    // Read here rather than in the post: only the browser knows a card is still on screen,
    // and a model that is not told reads a conversation in which it proposed nothing.
    await runTurn(message, undefined, waitingProposalTurns(waiting ? proposal : undefined));
  };

  const keptItem = (entry: OneCard): ReactNode => (
    <li
      key={`card-${entry.proposal.proposalId}`}
      className="qcms-assistant__turn"
      data-role="assistant"
    >
      <ActionCard
        id={`${cardId}-kept-${entry.proposal.proposalId}`}
        proposal={entry.proposal}
        card={entry.card}
        names={names}
        kept
        remainingMs={0}
        onConfirm={noop}
        onCancel={noop}
        onStop={noop}
        onDismissReveal={(index) => {
          dismissKeptReveal(entry.proposal.proposalId, index);
        }}
      />
    </li>
  );
  const openItem = (): ReactNode => {
    if (proposal === undefined || card === undefined) return null;
    return (
      <li
        key={`card-${proposal.proposalId}`}
        className="qcms-assistant__turn"
        data-role="assistant"
        ref={openCardRef}
      >
        <ActionCard
          id={cardId}
          proposal={proposal}
          card={card}
          names={names}
          {...(reason?.proposalId === proposal.proposalId
            ? { reason: reason.text, reasonIsReply: reason.repeatsReply }
            : {})}
          openOnArrival={opensDialog === proposal.proposalId}
          remainingMs={remainingWindowMs(windowRef.current, monotonicNow())}
          onConfirm={(typedInput) => void confirmCard(proposal, card, typedInput)}
          onCancel={() => {
            cancelOpen(proposal, card);
          }}
          onStop={() => {
            showCardOf(proposal.proposalId, requestStop(card));
          }}
          onDismissReveal={dismissOpenReveal}
        />
      </li>
    );
  };
  /* A card sits where it was proposed: after the reply that came with it and before whatever
     is said next. One keyed list, so a card moving from the foot to its place is the same
     element and keeps what was typed into it. */
  const cardItem = (proposalId: string): ReactNode => {
    if (proposal?.proposalId === proposalId) return openItem();
    const entry = cards.kept.find((candidate) => candidate.proposal.proposalId === proposalId);
    return entry === undefined ? null : keptItem(entry);
  };
  const items = listItems({
    shown,
    cards,
    cardItem,
    edits: (turnId) => turnHooks?.renderEdits(turnId),
    live: live === undefined ? null : <LiveTurn key="live" live={live} />,
    held: turnHooks?.renderHeld?.(),
  });

  return (
    <div className="qcms-assistant__conversation">
      {conversation.dropped > 0 && (
        <p className="qcms-assistant__note" data-testid="qcms-assistant-trimmed">
          {t("agent.trimmed")}
        </p>
      )}
      {/* Make the scrolling conversation focusable; prose-only turns otherwise offer no keyboard entry to its
   scroll region. */}
      <ol
        className="qcms-assistant__turns"
        data-testid="qcms-assistant-turns"
        tabIndex={0}
        aria-label={t("agent.conversationLabel")}
        ref={turnsRef}
        onScroll={(event) => {
          const list = event.currentTarget;
          if (followsNewest.current && Math.abs(list.scrollTop - placedAt.current) <= 1) return;
          // Away from the foot is the reader taking over; back at it, the newest is followed again.
          followsNewest.current =
            list.scrollHeight - list.scrollTop - list.clientHeight <= BOTTOM_SLACK_PX;
          setAwayFromNewest(!followsNewest.current);
        }}
      >
        {items}
      </ol>
      {awayFromNewest ? (
        <div className="qcms-assistant__jump">
          <button
            type="button"
            aria-label={t("agent.jumpToNewest")}
            title={t("agent.jumpToNewest")}
            data-testid="qcms-assistant-jump"
            onClick={() => {
              const list = turnsRef.current;
              if (list === null) return;
              followsNewest.current = true;
              reveal();
              setAwayFromNewest(false);
            }}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M12 5v14M6 13l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      ) : null}
      {proposal === undefined ||
      card === undefined ||
      ownDecisionSeen ||
      !pinsDecision({
        waiting,
        typedConfirmation: typedConfirmation(proposal.steps) !== undefined,
        ...boxes,
      }) ? null : (
        /* The card's own Confirm and Cancel stay the controls: these two repeat them where a
           tall card has pushed them out of view, so they are hidden from the accessibility
           tree and out of the tab order rather than offering a second Confirm to announce. */
        <div
          aria-hidden="true"
          className="qcms-assistant__decide"
          data-testid="qcms-assistant-pinned-decision"
        >
          <button
            className="qcms-assistant__decide-confirm"
            type="button"
            tabIndex={-1}
            disabled={!canConfirm(card)}
            onClick={() => void confirmCard(proposal, card)}
          >
            {proposal.steps.length > 1
              ? t("agent.card.confirmAll", { count: proposal.steps.length })
              : t("agent.card.confirm")}
          </button>
          <button
            className="qcms-assistant__decide-cancel"
            type="button"
            tabIndex={-1}
            onClick={() => {
              cancelOpen(proposal, card);
            }}
          >
            {t("agent.card.cancel")}
          </button>
        </div>
      )}
      {shown.length === 0 && live === undefined && (
        <div className="qcms-assistant__welcome">
          <AssistMark size={24} decorative />
          <p className="qcms-assistant__empty" data-testid="qcms-assistant-empty">
            {emptyText ?? t("agent.empty")}
          </p>
        </div>
      )}
      {failure !== undefined && (
        <p className="qcms-assistant__error" data-testid="qcms-assistant-error">
          <svg
            className="qcms-assistant__error-mark"
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v6" strokeLinecap="round" />
            <circle cx="12" cy="16.5" r="0.9" fill="currentColor" stroke="none" />
          </svg>
          <span>{messageForError(failure)}</span>
        </p>
      )}
      {turnHooks?.renderBar?.()}
      {ranPlan === undefined || live !== undefined || waiting || screen === undefined ? null : (
        <FollowUps
          steps={ranPlan.steps}
          onAsk={(message) => {
            followsNewest.current = true;
            void runTurn(message, undefined, []);
          }}
        />
      )}
      <div className="qcms-assistant__composer">
        <label className="qcms-visually-hidden" htmlFor="qcms-assistant-composer">
          {t("agent.composer")}
        </label>
        <textarea
          id="qcms-assistant-composer"
          ref={composerRef}
          rows={2}
          value={value}
          placeholder={t("agent.composer")}
          data-testid="qcms-assistant-composer"
          onChange={(event) => {
            setValue(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey) return;
            event.preventDefault();
            void send();
          }}
        />
        <div className="qcms-assistant__composer-foot">
          <span className="qcms-assistant__composer-hint" aria-hidden="true">
            {t("agent.composer.hint")}
          </span>
          {live === undefined ? (
            <span data-testid="qcms-assistant-send">
              <button
                type="button"
                className="qcms-assistant__send"
                aria-label={t("agent.send")}
                title={t("agent.send")}
                disabled={value.trim() === "" || screen === undefined}
                onClick={() => {
                  void send();
                }}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.25"
                  aria-hidden="true"
                >
                  <path d="M12 19V5M6 11l6-6 6 6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </span>
          ) : (
            <span data-testid="qcms-assistant-stop">
              <button
                type="button"
                className="qcms-assistant__send"
                data-kind="stop"
                aria-label={t("agent.stop")}
                title={t("agent.stop")}
                onClick={() => {
                  stoppedRef.current = true;
                  abortRef.current?.abort();
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" />
                </svg>
              </button>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function SaidTurn({
  turn,
}: {
  readonly turn: Exclude<ShownTurn, { role: "edits" } | { role: "card" }>;
}) {
  if (turn.role === "failed") {
    return (
      <li className="qcms-assistant__turn" data-role="failed">
        <p className="qcms-assistant__unanswered">{turn.content}</p>
      </li>
    );
  }
  if (turn.role === "user") {
    return (
      <li className="qcms-assistant__turn" data-role="user">
        <div className="qcms-assistant__said">
          <p className="qcms-assistant__speaker">{t("agent.speaker.you")}</p>
          <div className="qcms-assistant__bubble">
            <AssistMarkdown text={turn.content} />
          </div>
        </div>
      </li>
    );
  }
  return (
    <li className="qcms-assistant__turn" data-role="assistant">
      <AssistMark size={20} />
      <div className="qcms-assistant__segments">
        <p className="qcms-assistant__speaker">{t("agent.speaker.assistant")}</p>
        {turn.view.segments.map((segment, at) => (
          <Segment key={`${segment.kind}:${String(at)}`} segment={segment} />
        ))}
      </div>
    </li>
  );
}

/* The conversation's rows in the order they happened. A card not yet placed (its turn is still
   streaming) follows the live reply; kept cards keep the place they were proposed in. */
function listItems(input: {
  readonly shown: readonly ShownTurn[];
  readonly cards: CardsView;
  readonly cardItem: (proposalId: string) => ReactNode;
  readonly edits: (turnId: string) => ReactNode;
  readonly live: ReactNode;
  readonly held: ReactNode;
}): readonly ReactNode[] {
  const { shown, cards, cardItem } = input;
  const placed = new Set(shown.flatMap((turn) => (turn.role === "card" ? [turn.proposalId] : [])));
  const items: ReactNode[] = [];
  for (const [index, turn] of shown.entries()) {
    if (turn.role === "card") {
      items.push(cardItem(turn.proposalId));
    } else if (turn.role === "edits") {
      items.push(
        <li
          key={`edits-${turn.turnId}`}
          className="qcms-assistant__turn"
          data-role="assistant"
          data-testid="qcms-builder-edits"
        >
          {input.edits(turn.turnId)}
        </li>,
      );
    } else {
      items.push(<SaidTurn key={`${turn.role}-${String(index)}`} turn={turn} />);
    }
  }
  items.push(input.live);
  for (const entry of cards.kept) {
    if (!placed.has(entry.proposal.proposalId)) items.push(cardItem(entry.proposal.proposalId));
  }
  items.push(<Fragment key="held">{input.held}</Fragment>);
  const open = cards.open?.proposal.proposalId;
  if (open !== undefined && !placed.has(open)) items.push(cardItem(open));
  return items;
}

function LiveTurn({ live }: { readonly live: { readonly segments: readonly TurnSegment[] } }) {
  return (
    <li
      className="qcms-assistant__turn"
      data-role="assistant"
      data-testid="qcms-assistant-streaming"
      aria-busy="true"
    >
      <AssistMark size={20} working />
      <div className="qcms-assistant__segments">
        <p className="qcms-assistant__speaker">{t("agent.speaker.assistant")}</p>
        {live.segments.length === 0 ? (
          <p>
            {t("forms.assist.working")}
            <span className="qcms-assist-caret" aria-hidden="true" />
          </p>
        ) : (
          live.segments.map((segment, at) => (
            <Segment
              key={`${segment.kind}:${String(at)}`}
              segment={segment}
              pending={at === live.segments.length - 1 && quietTail(live.segments)}
              trailing={
                at === live.segments.length - 1 ? (
                  <span className="qcms-assist-caret" aria-hidden="true" />
                ) : undefined
              }
            />
          ))
        )}
        {quietTail(live.segments) && live.segments.at(-1)?.kind !== "steps" ? (
          <p className="qcms-assistant__busy" data-testid="qcms-assistant-busy">
            <span className="qcms-assist-steps__pulse" aria-hidden="true" />
            {t("agent.stillWorking")}
          </p>
        ) : null}
      </div>
    </li>
  );
}

function FollowUps({
  steps,
  onAsk,
}: {
  readonly steps: AgentProposal["steps"];
  readonly onAsk: (message: string) => void;
}) {
  const next = followUps(steps);
  if (next.length === 0) return null;
  return (
    <div
      className="qcms-assistant__followups"
      role="group"
      aria-label={t("agent.followUp.label")}
      data-testid="qcms-assistant-followups"
    >
      {next.map((key) => (
        <button
          key={key}
          type="button"
          className="qcms-assistant__followup"
          onClick={() => {
            onAsk(t(key));
          }}
        >
          {t(key)}
        </button>
      ))}
    </div>
  );
}

/* Between one finished step and the next thing said, nothing on the turn moves: every step is
   ticked and no text is streaming. The turn says it is still working rather than look done. */
function quietTail(segments: readonly TurnSegment[]): boolean {
  const last = segments.at(-1);
  if (last === undefined || last.kind === "text") return false;
  if (last.kind === "thinking") return last.endedAt !== undefined;
  return last.steps.every((step) => step.state !== "running");
}

function Segment({
  segment,
  trailing,
  pending = false,
}: {
  readonly segment: TurnSegment;
  readonly trailing?: ReactNode;
  /** Every step here is ticked and the turn is not over: the next one is on its way. */
  readonly pending?: boolean;
}) {
  if (segment.kind === "text") return <AssistMarkdown text={segment.text} trailing={trailing} />;
  if (segment.kind === "thinking") return <Thinking segment={segment} />;
  return <StepTimeline steps={segment.steps} pending={pending} />;
}

function Thinking({ segment }: { readonly segment: Extract<TurnSegment, { kind: "thinking" }> }) {
  const running = segment.endedAt === undefined;
  const seconds = running
    ? undefined
    : Math.max(1, Math.round((segment.endedAt - segment.startedAt) / 1000));
  return (
    <details className="qcms-assist-think" data-testid="qcms-assistant-thinking">
      <summary>
        <span>{t("forms.assist.thinking")}</span>
        {running ? (
          <span className="qcms-assist-think__pulse" aria-hidden="true" />
        ) : (
          <span className="qcms-assist-think__took">
            {t("forms.assist.thoughtFor", { seconds: String(seconds) })}
          </span>
        )}
      </summary>
      <p className="qcms-assist-think__body">{segment.text}</p>
    </details>
  );
}

const STEP_STATE_LABELS: Readonly<Record<StepState, MessageKey>> = {
  running: "forms.assist.stepRunning",
  done: "forms.assist.stepDone",
  failed: "forms.assist.stepFailed",
  interrupted: "forms.assist.stepInterrupted",
};

function StepIcon({ state }: { readonly state: StepState }) {
  if (state === "running") return <span className="qcms-assist-steps__pulse" />;
  const path = {
    done: "M20 6 9 17l-5-5",
    failed: "M18 6 6 18M6 6l12 12",
    interrupted: "M5 12h14",
  }[state];
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
      <path d={path} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * A run of identical rows says nothing five rows the second four cannot, and none of them
 * names its subject.
 */
export function collapsedSteps(
  steps: readonly TurnStep[],
): readonly { readonly at: number; readonly step: TurnStep; readonly count: number }[] {
  const rows: { at: number; step: TurnStep; count: number }[] = [];
  for (const [at, step] of steps.entries()) {
    const last = rows.at(-1);
    if (
      last !== undefined &&
      last.step.label === step.label &&
      last.step.state === step.state &&
      wasRetried(steps, last.at) === wasRetried(steps, at)
    ) {
      last.count += 1;
      continue;
    }
    rows.push({ at, step, count: 1 });
  }
  return rows;
}

function StepTimeline({
  steps,
  pending = false,
}: {
  readonly steps: readonly TurnStep[];
  readonly pending?: boolean;
}) {
  return (
    <ol
      className="qcms-assist-steps"
      aria-label={t("forms.assist.stepsLabel")}
      data-testid="qcms-assistant-steps"
    >
      {collapsedSteps(steps).map(({ at, step, count }) => {
        const again = wasRetried(steps, at);
        const problem = !again && (step.state === "failed" || step.state === "interrupted");
        return (
          <li key={`${step.label}:${String(at)}`} data-state={again ? "retried" : step.state}>
            <span className="qcms-assist-steps__icon" aria-hidden="true">
              <StepIcon state={again ? "interrupted" : step.state} />
            </span>
            <span>
              {count === 1
                ? t(step.label)
                : t("forms.assist.stepTimes", { label: t(step.label), count })}
            </span>
            <span className="qcms-visually-hidden">, </span>
            <span className={problem ? "qcms-assist-steps__state" : "qcms-visually-hidden"}>
              {again ? t("forms.assist.stepRetried") : t(STEP_STATE_LABELS[step.state])}
            </span>
          </li>
        );
      })}
      {/* Where the next step will land, so the list does not look finished while the turn runs. */}
      {pending ? (
        <li data-state="running" data-testid="qcms-assistant-busy">
          <span className="qcms-assist-steps__icon" aria-hidden="true">
            <StepIcon state="running" />
          </span>
          <span>{t("agent.stillWorking")}</span>
        </li>
      ) : null}
    </ol>
  );
}

type ShownTurn =
  | { readonly role: "user"; readonly content: string }
  | { readonly role: "assistant"; readonly view: AssistantTurnView }
  | { readonly role: "edits"; readonly turnId: string }
  /** Why the turn above got no reply. */
  | { readonly role: "failed"; readonly content: string }
  /** Where a card sits in the conversation; the card itself lives with the other cards. */
  | { readonly role: "card"; readonly proposalId: string };

/** Filled while a turn streams; acted on only once it has ended cleanly. */
interface BuilderTurnEvents {
  edits?: BuilderEdits;
  wizard?: string;
  held?: HeldState;
}

/** What is on screen follows the history's own cap, so the panel's note is true of both. */
function capped(turns: readonly ShownTurn[]): readonly ShownTurn[] {
  return turns.length > CONVERSATION_TURN_CAP ? turns.slice(-CONVERSATION_TURN_CAP) : turns;
}

function restored(turns: readonly AgentTurnRecord[]): readonly ShownTurn[] {
  return turns.flatMap((turn): readonly ShownTurn[] => {
    if (!isProseTurn(turn) || turn.role === "result") return [];
    if (turn.role === "user") return [{ role: "user", content: turn.content }];
    return [
      {
        role: "assistant",
        view: finishTurn(applyTurnEvent(EMPTY_TURN, { type: "text", delta: turn.content })),
      },
    ];
  });
}
