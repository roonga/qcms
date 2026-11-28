"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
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

/** A hold the API refused carries one of these codes; anything else is a check that can pass later. */
const HOLD_REFUSAL = /^AGENT_HOLD_/u;

export interface HeldController {
  readonly held: HeldState | undefined;
  readonly rows: readonly HeldRow[];
  readonly saveable: boolean;
  readonly saving: boolean;
  readonly message: string | undefined;
  readonly notPlaced: number;
  readonly announcement: string;
  readonly save: () => void;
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

interface PendingLeave {
  readonly kind: HeldLeave;
  readonly href: string;
}

/**
 * The builder's held proposal: the store bound to this user and form, Save to library and the
 * questions asked before the publish screen and on leaving. It never writes anything itself:
 * Save to library asks the API for a card, and only that card's Confirm runs.
 */
export function HeldProvider({
  formId,
  userId,
  workspaceId,
  draft,
  card,
  builderPath,
  publishHref,
  onShowAssistant,
  children,
}: {
  readonly formId: string;
  readonly userId: string;
  readonly workspaceId: string;
  readonly draft: DraftForm | null;
  readonly card: ((proposed: HeldProposalWire) => Promise<HeldCardState>) | undefined;
  readonly builderPath: string;
  readonly publishHref: string;
  /** The narrow layout shows one pane at a time, and the card belongs to the assistant's. */
  readonly onShowAssistant: () => void;
  readonly children: ReactNode;
}) {
  const router = useRouter();
  const held = useHeld(heldStorageKey(userId, workspaceId, formId), userId);
  const presenter = useRef<CardPresenter | undefined>(undefined);
  const waiting = useRef<HeldCard | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string>();
  const [notPlaced, setNotPlaced] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const [pending, setPending] = useState<PendingLeave | null>(null);
  const showAssistant = useRef(onShowAssistant);
  useEffect(() => {
    showAssistant.current = onShowAssistant;
  });

  const rows = useMemo(() => (held === undefined ? [] : heldRows(held, draft)), [draft, held]);
  const saveable = held !== undefined && canSave(held, draft) && card !== undefined;

  const afterRun = useCallback(
    (heldCard: HeldCard) =>
      (settled: AgentCardView): Promise<BuilderEdits | undefined> => {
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
    (heldCard: HeldCard) => {
      const count = heldCard.proposal.steps.length;
      const proposal = {
        ...heldCard.proposal,
        title: tPlural("builder.held.cardTitle.one", "builder.held.cardTitle.other", count),
      };
      const show = presenter.current;
      if (show === undefined) {
        waiting.current = heldCard;
        showAssistant.current();
        return;
      }
      show(proposal, afterRun(heldCard));
    },
    [afterRun],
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

  const save = useCallback(() => {
    if (held === undefined || card === undefined || saving) return;
    setSaving(true);
    setMessage(undefined);
    setNotPlaced(0);
    const settle = (result: HeldCardState): void => {
      setSaving(false);
      if (result.status === "card") {
        present(result.card);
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
  }, [card, held, present, saving]);

  const discard = useCallback((n: number) => {
    const now = currentHeld();
    if (now === undefined) return;
    publishHeld(discardStep(now, n));
    setAnnouncement(t("builder.held.announce.discarded"));
  }, []);

  const discardAll = useCallback(() => {
    publishHeld(undefined);
    setMessage(undefined);
    setAnnouncement(t("builder.held.announce.discardedAll"));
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

  const controller = useMemo<HeldController>(
    () => ({
      held,
      rows,
      saveable,
      saving,
      message,
      notPlaced,
      announcement,
      save,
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
      discard,
      discardAll,
      held,
      message,
      notPlaced,
      proposed,
      publish,
      replace,
      rows,
      save,
      saveable,
      saving,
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
            save();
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

function saveLabel(count: number): string {
  return tPlural("builder.held.save.one", "builder.held.save.other", count);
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
            {saveLabel(count)}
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

/** The proposed questions as the conversation lists them, each with its own Discard. */
export function HeldList(): ReactNode {
  const controller = useHeldController();
  if (controller === undefined || controller.rows.length === 0) return null;
  const { rows, discard } = controller;
  return (
    <li className="qcms-assistant__turn" data-role="assistant" data-testid="qcms-builder-held">
      <div className="qcms-builder-held">
        <p className="qcms-builder-held__heading">
          {tPlural("builder.held.heading.one", "builder.held.heading.other", rows.length)}
        </p>
        <ul className="qcms-builder-held__list" aria-label={t("builder.held.listLabel")}>
          {rows.map((row) => {
            const label = row.label === "" ? row.questionId : row.label;
            return (
              <li
                key={row.n}
                className="qcms-builder-held__row"
                data-testid="qcms-builder-held-row"
              >
                <span className="qcms-builder-held__label">{label}</span>
                <span className="qcms-tag qcms-tag--info">{t(KIND_LABELS[row.kind])}</span>
                {row.type !== "" && (
                  <span className="qcms-builder-held__type">
                    {t(`questions.type.${row.type}` as MessageKey)}
                  </span>
                )}
                {row.stepGone && (
                  <span className="qcms-tag qcms-tag--danger">{t("builder.held.stepGone")}</span>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onPress={() => {
                    discard(row.n);
                  }}
                >
                  {t("builder.held.discard")}
                  <span className="sr-only">{`, ${t("builder.held.discardName", { label })}`}</span>
                </Button>
              </li>
            );
          })}
        </ul>
      </div>
    </li>
  );
}

/** Shown above the composer while anything is proposed, so the decision is never out of sight. */
export function SaveBar(): ReactNode {
  const controller = useHeldController();
  if (controller === undefined) return null;
  const { held, rows, saveable, saving, message, notPlaced, announcement } = controller;
  const live = (
    <p className="sr-only" aria-live="polite" data-testid="qcms-builder-held-announce">
      {announcement}
    </p>
  );
  if (held === undefined) {
    return (
      <>
        {notPlaced > 0 && (
          <p className="qcms-builder-savebar__note" data-testid="qcms-builder-not-placed">
            {tPlural("builder.held.notPlaced.one", "builder.held.notPlaced.other", notPlaced)}
          </p>
        )}
        {live}
      </>
    );
  }
  const stepGone = rows.some((row) => row.stepGone);
  return (
    <div
      className="qcms-builder-savebar"
      role="region"
      aria-label={t("builder.held.bar.label")}
      data-testid="qcms-builder-savebar"
    >
      <p className="qcms-builder-savebar__text">
        {held.refused === undefined
          ? tPlural("builder.held.bar.one", "builder.held.bar.other", rows.length)
          : t("builder.held.refused")}
      </p>
      {stepGone && held.refused === undefined && (
        <p className="qcms-builder-savebar__note">{t("builder.held.bar.stepGone")}</p>
      )}
      {message !== undefined && (
        <p className="qcms-builder-savebar__error" role="alert">
          {message}
        </p>
      )}
      {notPlaced > 0 && (
        <p className="qcms-builder-savebar__note" data-testid="qcms-builder-not-placed">
          {tPlural("builder.held.notPlaced.one", "builder.held.notPlaced.other", notPlaced)}
        </p>
      )}
      <div className="qcms-builder-savebar__actions">
        {held.refused === undefined && (
          <Button
            variant="primary"
            size="sm"
            isDisabled={!saveable || saving}
            onPress={controller.save}
          >
            {saving ? t("builder.held.preparing") : saveLabel(rows.length)}
          </Button>
        )}
        <Button variant="secondary" size="sm" onPress={controller.discardAll}>
          {t("builder.held.discardAll")}
        </Button>
      </div>
      {live}
    </div>
  );
}
