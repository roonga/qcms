"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { Button, Dialog } from "@/components/kit";
import type { CardPresenter } from "@/components/agent/assistant-conversation";
import { placementsToSave, ranSteps, type HeldCard } from "@/lib/agent/held-card";
import { heldLeave, type HeldLeave } from "@/lib/agent/held-leave";
import {
  canSave,
  discardStep,
  heldRows,
  heldStorageKey,
  withoutRun,
  type HeldProposalWire,
  type HeldRow,
  type HeldState,
} from "@/lib/agent/held-proposal";
import { currentHeld, publishHeld, useHeld } from "@/lib/agent/held-store";
import { cardMatchesHeld, heldHeadline, heldPlace } from "@/lib/agent/held-summary";
import type { AgentCardView } from "@/lib/agent/plan-state";
import type { BuilderEdits } from "@/lib/forms/assist-stream";
import type { HeldCardState } from "@/lib/forms/builder-state";
import type { DraftForm } from "@/lib/forms/types";
import { t, tPlural, type MessageKey } from "@/lib/i18n/en";
import { unexpected } from "@/lib/ops/unexpected";
import { plainNavigation } from "@/lib/shell/leave-operations";

const KIND_LABELS: Readonly<Record<HeldRow["kind"], MessageKey>> = {
  "question.create": "builder.held.kind.create",
  "question.saveDraft": "builder.held.kind.saveDraft",
  "question.newVersion": "builder.held.kind.newVersion",
};

const CHANGE_LABELS: Readonly<Record<NonNullable<HeldRow["change"]>, MessageKey>> = {
  optional: "builder.held.kind.optional",
  required: "builder.held.kind.required",
  wording: "builder.held.kind.wording",
};

/** A hold the API refused carries one of these codes; anything else is a check that can pass later. */
const HOLD_REFUSAL = /^AGENT_HOLD_/u;

/** Which of the card's two ways in is waiting on the API. */
type HeldRequest = "confirm" | "review";

export interface HeldController {
  readonly held: HeldState | undefined;
  readonly rows: readonly HeldRow[];
  /** What confirming does, in one sentence: the card's title and the minted card's too. */
  readonly title: string;
  readonly saveable: boolean;
  readonly requesting: HeldRequest | undefined;
  /** The minted card is in the conversation, so the proposal is not listed a second time. */
  readonly cardOpen: boolean;
  readonly message: string | undefined;
  readonly notPlaced: number;
  readonly announcement: string;
  /** The person's Confirm: asks the API for the card and runs it, with no second press. */
  readonly confirm: () => void;
  /** Asks the API for the card and opens it step by step; its own Confirm is what runs it. */
  readonly review: () => void;
  readonly discard: (n: number) => void;
  readonly discardAll: () => void;
  readonly replace: (held: HeldState) => void;
  readonly proposed: () => HeldProposalWire | undefined;
  readonly bindPresenter: (present: CardPresenter | undefined) => void;
  /** Asks first when questions are proposed; otherwise goes straight to the publish screen. */
  readonly publish: () => void;
}

const HeldContext = createContext<HeldController | undefined>(undefined);

export function useHeldController(): HeldController | undefined {
  return useContext(HeldContext);
}

function placedOutcomes(settled: AgentCardView) {
  return settled.steps.map((step) => {
    const version = step.result?.["version"];
    return { state: step.state, ...(typeof version === "number" ? { version } : {}) };
  });
}

function headline(held: HeldState, draft: DraftForm | null): string {
  const summary = heldHeadline(held, draft);
  if (summary.kind === "add-to-step") {
    return tPlural("builder.held.card.place.one", "builder.held.card.place.other", summary.count, {
      step: summary.step,
    });
  }
  if (summary.kind === "add-to-steps") {
    return tPlural(
      "builder.held.card.placeSteps.one",
      "builder.held.card.placeSteps.other",
      summary.count,
    );
  }
  return tPlural("builder.held.cardTitle.one", "builder.held.cardTitle.other", summary.count);
}

interface PendingLeave {
  readonly kind: HeldLeave;
  readonly href: string;
}

interface QueuedCard {
  readonly card: HeldCard;
  readonly confirmed: boolean;
}

/**
 * The builder's held proposal: the store bound to this user and form, its confirmation card and
 * the questions asked before the publish screen and on leaving. It never writes anything itself:
 * it asks the API for a card, and only that card's Confirm path runs.
 */
export function HeldProvider({
  formId,
  userId,
  draft,
  card,
  builderPath,
  publishHref,
  onShowAssistant,
  children,
}: {
  readonly formId: string;
  readonly userId: string;
  readonly draft: DraftForm | null;
  readonly card: ((proposed: HeldProposalWire) => Promise<HeldCardState>) | undefined;
  readonly builderPath: string;
  readonly publishHref: string;
  /** The narrow layout shows one pane at a time, and the card belongs to the assistant's. */
  readonly onShowAssistant: () => void;
  readonly children: ReactNode;
}) {
  const router = useRouter();
  const held = useHeld(heldStorageKey(userId, formId), userId);
  const presenter = useRef<CardPresenter | undefined>(undefined);
  const waiting = useRef<QueuedCard | undefined>(undefined);
  const [requesting, setRequesting] = useState<HeldRequest>();
  const [openCard, setOpenCard] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [notPlaced, setNotPlaced] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const [pending, setPending] = useState<PendingLeave | null>(null);
  const showAssistant = useRef(onShowAssistant);
  useEffect(() => {
    showAssistant.current = onShowAssistant;
  });

  const rows = useMemo(() => (held === undefined ? [] : heldRows(held, draft)), [draft, held]);
  const title = useMemo(() => (held === undefined ? "" : headline(held, draft)), [draft, held]);
  const saveable = held !== undefined && canSave(held, draft) && card !== undefined;

  const discardAll = useCallback(() => {
    publishHeld(undefined);
    setMessage(undefined);
    setAnnouncement(t("builder.held.announce.discardedAll"));
  }, []);

  const afterRun = useCallback(
    (heldCard: HeldCard) =>
      (settled: AgentCardView): Promise<BuilderEdits | undefined> => {
        setOpenCard(undefined);
        const ran = ranSteps(heldCard, placedOutcomes(settled));
        const now = currentHeld();
        if (now !== undefined) publishHeld(withoutRun(now, [...ran.keys()]));
        const toSave = placementsToSave(heldCard, ran);
        const missed = toSave.skipped.filter((edit) => ran.has(edit.step)).length;
        setNotPlaced(missed);
        return Promise.resolve(toSave.edits.length === 0 ? undefined : toSave);
      },
    [],
  );

  const present = useCallback(
    (queued: QueuedCard) => {
      const show = presenter.current;
      if (show === undefined) {
        waiting.current = queued;
        showAssistant.current();
        return;
      }
      const now = currentHeld();
      const title = now === undefined ? queued.card.proposal.title : headline(now, draft);
      const proposal = { ...queued.card.proposal, ...(title === undefined ? {} : { title }) };
      setOpenCard(proposal.proposalId);
      show(proposal, {
        onSettled: afterRun(queued.card),
        onClosed: (how) => {
          setOpenCard(undefined);
          if (how === "cancelled") discardAll();
        },
        confirmed: queued.confirmed && cardMatchesHeld(queued.card, now),
      });
    },
    [afterRun, discardAll, draft],
  );

  const bindPresenter = useCallback(
    (next: CardPresenter | undefined) => {
      presenter.current = next;
      const queued = waiting.current;
      if (next === undefined || queued === undefined) return;
      waiting.current = undefined;
      present(queued);
    },
    [present],
  );

  const request = useCallback(
    (how: HeldRequest) => {
      if (held === undefined || card === undefined || requesting !== undefined) return;
      setRequesting(how);
      setMessage(undefined);
      setNotPlaced(0);
      const settle = (result: HeldCardState): void => {
        setRequesting(undefined);
        if (result.status === "card") {
          present({ card: result.card, confirmed: how === "confirm" });
          return;
        }
        if (HOLD_REFUSAL.test(result.code)) {
          const now = currentHeld();
          if (now !== undefined) publishHeld({ ...now, refused: result.message });
          return;
        }
        setMessage(result.message);
      };
      card(held.proposal).then(settle, () => {
        settle({ status: "error", code: "UNREACHABLE", message: unexpected() });
      });
    },
    [card, held, present, requesting],
  );

  const confirm = useCallback(() => {
    request("confirm");
  }, [request]);

  const review = useCallback(() => {
    request("review");
  }, [request]);

  const discard = useCallback((n: number) => {
    const now = currentHeld();
    if (now === undefined) return;
    publishHeld(discardStep(now, n));
    setAnnouncement(t("builder.held.announce.discarded"));
  }, []);

  const replace = useCallback((next: HeldState) => {
    publishHeld(next);
    setMessage(undefined);
    setNotPlaced(0);
    setAnnouncement(t("builder.held.announce.held"));
  }, []);

  const proposed = useCallback((): HeldProposalWire | undefined => {
    const now = currentHeld();
    return now === undefined || now.refused !== undefined ? undefined : now.proposal;
  }, []);

  const publish = useCallback(() => {
    if ((currentHeld()?.proposal.steps.length ?? 0) > 0) {
      setPending({ kind: "publish", href: publishHref });
      return;
    }
    router.push(publishHref);
  }, [publishHref, router]);

  useEffect(() => {
    function onClick(event: MouseEvent): void {
      if (!(event.target instanceof Element)) return;
      const anchor = event.target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      const href = plainNavigation(
        event,
        {
          href: anchor.href,
          target: anchor.target,
          download: anchor.hasAttribute("download"),
          exempt: false,
        },
        window.location.origin,
      );
      if (href === undefined) return;
      const kind = heldLeave(builderPath, href, currentHeld()?.proposal.steps.length ?? 0);
      if (kind === undefined) return;
      // Capture phase on the document, so neither Next's Link nor the browser sees the click.
      event.preventDefault();
      event.stopPropagation();
      setPending({ kind, href });
    }
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
    };
  }, [builderPath]);

  const cardOpen = openCard !== undefined;
  const controller = useMemo<HeldController>(
    () => ({
      held,
      rows,
      title,
      saveable,
      requesting,
      cardOpen,
      message,
      notPlaced,
      announcement,
      confirm,
      review,
      discard,
      discardAll,
      replace,
      proposed,
      bindPresenter,
      publish,
    }),
    [
      announcement,
      bindPresenter,
      cardOpen,
      confirm,
      discard,
      discardAll,
      held,
      message,
      notPlaced,
      proposed,
      publish,
      replace,
      requesting,
      review,
      rows,
      saveable,
      title,
    ],
  );

  return (
    <HeldContext.Provider value={controller}>
      {children}
      {pending !== null && (
        <HeldLeaveDialog
          pending={pending}
          count={rows.length}
          saveable={saveable}
          onClose={() => {
            setPending(null);
          }}
          onSave={() => {
            setPending(null);
            review();
          }}
          onDiscard={() => {
            setPending(null);
            discardAll();
            router.push(pending.href);
          }}
          onKeep={() => {
            setPending(null);
            router.push(pending.href);
          }}
        />
      )}
    </HeldContext.Provider>
  );
}

function HeldLeaveDialog({
  pending,
  count,
  saveable,
  onClose,
  onSave,
  onDiscard,
  onKeep,
}: {
  readonly pending: PendingLeave;
  readonly count: number;
  readonly saveable: boolean;
  readonly onClose: () => void;
  readonly onSave: () => void;
  readonly onDiscard: () => void;
  readonly onKeep: () => void;
}) {
  const publishing = pending.kind === "publish";
  return (
    <Dialog
      isOpen
      role="alertdialog"
      title={t(publishing ? "builder.held.publish.title" : "builder.held.leave.title")}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <div className="flex flex-col gap-4" data-testid="qcms-builder-held-dialog">
        <p className="text-sm text-(--color-text)">
          {t(publishing ? "builder.held.publish.body" : "builder.held.leave.body")}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="md" isDisabled={!saveable} onPress={onSave}>
            {tPlural("builder.held.save.one", "builder.held.save.other", count)}
          </Button>
          {!publishing && (
            <Button variant="secondary" size="md" onPress={onKeep}>
              {t("builder.held.keep")}
            </Button>
          )}
          <Button variant="secondary" size="md" onPress={onDiscard}>
            {t("builder.held.discardAll")}
          </Button>
          {publishing && (
            <Button variant="ghost" size="md" onPress={onClose}>
              {t("builder.held.cancel")}
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function HeldRowItem({
  row,
  held,
  draft,
  onDiscard,
}: {
  readonly row: HeldRow;
  readonly held: HeldState;
  readonly draft: DraftForm | null;
  readonly onDiscard: (n: number) => void;
}) {
  const label = row.label === "" ? row.questionId : row.label;
  const place = heldPlace(
    held.proposal.steps.find((step) => step.n === row.n),
    draft,
  );
  return (
    <li className="qcms-builder-held__row" data-testid="qcms-builder-held-row">
      <span className="qcms-builder-held__what">
        <span className="qcms-builder-held__label">{label}</span>
        <span className="qcms-builder-held__tags">
          <span className="qcms-tag qcms-tag--info">
            {t(row.change === undefined ? KIND_LABELS[row.kind] : CHANGE_LABELS[row.change])}
          </span>
          {row.type !== "" && (
            <span className="qcms-builder-held__type">
              {t(`questions.type.${row.type}` as MessageKey)}
            </span>
          )}
          {row.stepGone && (
            <span className="qcms-tag qcms-tag--danger">{t("builder.held.stepGone")}</span>
          )}
        </span>
        {place.kind === "step" && (
          <span className="qcms-builder-held__type">
            {t("builder.held.row.step", { step: place.title })}
          </span>
        )}
        {place.kind === "repin" && (
          <span className="qcms-builder-held__type">{t("builder.held.row.repin")}</span>
        )}
      </span>
      <Button
        variant="ghost"
        size="sm"
        onPress={() => {
          onDiscard(row.n);
        }}
      >
        {t("builder.held.discard")}
        <span className="sr-only">{`, ${t("builder.held.discardName", { label })}`}</span>
      </Button>
    </li>
  );
}

/**
 * The held proposal as a card in the conversation: what confirming adds to the library and where
 * each question goes. Confirm asks the API for the real card and runs it; Cancel discards.
 */
export function HeldProposalCard({ draft }: { readonly draft: DraftForm | null }): ReactNode {
  const controller = useHeldController();
  const titleId = useId();
  if (controller === undefined) return null;
  const { held, rows, saveable, requesting, message } = controller;
  if (held === undefined || rows.length === 0 || controller.cardOpen) return null;
  const refused = held.refused !== undefined;
  const stepGone = rows.some((row) => row.stepGone);
  return (
    <li className="qcms-assistant__turn" data-role="assistant" data-testid="qcms-builder-held">
      <article className="qcms-acard qcms-builder-held" aria-labelledby={titleId}>
        <header className="qcms-acard__head">
          <h2 className="qcms-acard__title" id={titleId}>
            {controller.title}
          </h2>
          {!refused && (
            <span className="qcms-acard__state" data-s="proposed">
              {t("agent.card.state.proposed")}
            </span>
          )}
        </header>
        <div className="qcms-builder-held__body">
          <p className="qcms-builder-held__note" data-testid="qcms-builder-held-note">
            {refused ? t("builder.held.refused") : t("builder.held.card.note")}
          </p>
          <ul className="qcms-builder-held__list" aria-label={t("builder.held.listLabel")}>
            {rows.map((row) => (
              <HeldRowItem
                key={row.n}
                row={row}
                held={held}
                draft={draft}
                onDiscard={controller.discard}
              />
            ))}
          </ul>
          {stepGone && !refused && (
            <p className="qcms-builder-held__note">{t("builder.held.bar.stepGone")}</p>
          )}
          {message !== undefined && (
            <p className="qcms-builder-held__error" role="alert">
              {message}
            </p>
          )}
        </div>
        <footer className="qcms-acard__foot">
          {!refused && (
            <Button
              variant="primary"
              size="md"
              isDisabled={!saveable || requesting !== undefined}
              onPress={controller.confirm}
            >
              {requesting === "confirm" ? t("builder.held.preparing") : t("agent.card.confirm")}
            </Button>
          )}
          <Button variant="ghost" size="md" onPress={controller.discardAll}>
            {refused ? t("builder.held.discardAll") : t("agent.card.cancel")}
          </Button>
          {!refused && (
            <button
              className="qcms-acard__link"
              type="button"
              data-testid="qcms-builder-held-review"
              disabled={!saveable || requesting !== undefined}
              onClick={controller.review}
            >
              {t(rows.length > 1 ? "agent.card.open" : "agent.card.openOne")}
            </button>
          )}
        </footer>
      </article>
    </li>
  );
}

/** What the held proposal reports once its card is gone, and its announcements. */
export function HeldStatus(): ReactNode {
  const controller = useHeldController();
  if (controller === undefined) return null;
  const { notPlaced, announcement } = controller;
  return (
    <>
      {notPlaced > 0 && (
        <p className="qcms-builder-held__note" data-testid="qcms-builder-not-placed">
          {tPlural("builder.held.notPlaced.one", "builder.held.notPlaced.other", notPlaced)}
        </p>
      )}
      <p className="sr-only" aria-live="polite" data-testid="qcms-builder-held-announce">
        {announcement}
      </p>
    </>
  );
}
