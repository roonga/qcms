"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import type { AgentPlanStep, AgentProposal } from "@/lib/forms/assist-stream";
import {
  isTypedConfirmed,
  isTypedInputReady,
  minutesLeft,
  planNames,
  planTitleSubject,
  stepTitle,
  typedConfirmation,
  typedInputField,
} from "@/lib/agent/card-copy";
import {
  canConfirm,
  headingChip,
  holdsReveal,
  runningLine,
  proposalWindowMs,
  showsStepChips,
  type AgentCardView,
} from "@/lib/agent/plan-state";
import { t, tPlural } from "@/lib/i18n/en";

import { AgentCardDialog } from "./card-dialog";
import {
  CardFooter,
  IrreversibleBand,
  ReasonBlock,
  reportedResults,
  StepItem,
  stepRows,
  StepRun,
} from "./card-parts";

/* Proposal consequences must come from trusted step data; model prose cannot weaken the screen's own
   confirmation requirements. */

export interface ActionCardProps {
  readonly id?: string;
  readonly proposal: AgentProposal;
  readonly card: AgentCardView;
  readonly reason?: string;
  /**
   * The reply directly above the card is the reason and nothing more, so the card does not say it
   * a second time. The review dialog covers that reply, and still quotes it.
   */
  readonly reasonIsReply?: boolean;
  /** The value the person typed on the card, where the plan asked for one. */
  readonly onConfirm: (typedInput?: string) => void;
  readonly onCancel: () => void;
  readonly onStop: () => void;
  readonly onOpenScreen?: () => void;
  readonly focusOnArrival?: boolean;
  readonly remainingMs?: number;
  readonly onDismissReveal?: (index: number) => void;
  /**
   * A card the conversation keeps above the live one, because it ran or still holds a reveal. It
   * reports its outcome without taking focus to it a second time, and carries `data-held` for as
   * long as the reveal is on it.
   */
  readonly kept?: boolean;
  /** Titles the screen knows for ids the proposal only names. */
  readonly names?: ReadonlyMap<string, string> | undefined;
  /** Opens straight in the dialog: a card the person asked for rather than one a turn put up. */
  readonly openOnArrival?: boolean;
}

function shownReason(props: ActionCardProps): string | undefined {
  return props.reasonIsReply === true ? undefined : props.reason;
}

export function ActionCard(props: ActionCardProps): React.ReactElement {
  const { proposal, card } = props;
  const generated = useId();
  const base = props.id ?? generated;
  const titleId = `${base}-title`;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const [typed, setTyped] = useState("");
  const [input, setInput] = useState("");
  const [open, setOpen] = useState(false);
  const wasOpen = useRef(false);
  const remainingMs = props.remainingMs ?? proposalWindowMs(proposal);
  const kept = props.kept === true;

  useEffect(() => {
    if (props.focusOnArrival === true) headingRef.current?.focus();
    // Focus on arrival only; later renders must not interrupt the operator.
  }, [props.focusOnArrival]);

  const opensFor = props.openOnArrival === true ? proposal.proposalId : undefined;
  useEffect(() => {
    if (opensFor !== undefined) setOpen(true);
  }, [opensFor]);

  // The dialog hands focus back to the control that opened it, whatever closed it.
  useEffect(() => {
    if (open) wasOpen.current = true;
    else if (wasOpen.current) {
      wasOpen.current = false;
      openRef.current?.focus();
    }
  }, [open]);

  const chips = showsStepChips(card);
  const chip = headingChip(card);
  const reported = reportedResults(card);
  const multi = proposal.steps.length > 1;
  const required = typedConfirmation(proposal.steps);
  const inputField = typedInputField(proposal.steps);
  const confirmable =
    canConfirm(card) && isTypedConfirmed(typed, required) && isTypedInputReady(inputField, input);
  const confirm = (): void => {
    props.onConfirm(inputField === undefined ? undefined : input.trim());
  };
  const live = runningLine(card);
  const minutes = minutesLeft(remainingMs);
  const names = planNames(proposal, props.names);

  function onKeyDown(event: KeyboardEvent<HTMLElement>): void {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    if (card.state === "proposed") props.onCancel();
    else if (card.state === "running" && !card.stopping) props.onStop();
  }

  return (
    <>
      <article
        className="qcms-acard"
        id={base}
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
        {...(kept ? { "data-kept": "true" } : {})}
        {...(kept && holdsReveal(card) ? { "data-held": "true" } : {})}
      >
        <header className="qcms-acard__head">
          <h2 className="qcms-acard__title" id={titleId} tabIndex={-1} ref={headingRef}>
            {multi
              ? // The assistant's own outcome line where it wrote one. A single-step card
                // keeps the catalogue's sentence, which is the only place that step's words
                // appear at all.
                (proposal.title ??
                tPlural(
                  "agent.card.planTitle.one",
                  "agent.card.planTitle.other",
                  proposal.steps.length,
                  { subject: planTitleSubject(proposal.steps, reported, names) },
                ))
              : stepTitle(proposal.steps[0] as AgentPlanStep, reported, proposal.steps, names)}
          </h2>
          <span className="qcms-acard__state" data-s={card.state}>
            {t(chip.key, chip.params)}
          </span>
        </header>

        <IrreversibleBand steps={proposal.steps} />

        <ReasonBlock reason={shownReason(props)} />

        <ol className="qcms-acard__steps" aria-label={t("agent.card.stepsLabel")}>
          {stepRows(proposal.steps, card.steps).map(({ start, length }) =>
            length > 1 ? (
              <StepRun
                key={`run-${String(start)}`}
                row={{ start, length }}
                steps={proposal.steps}
                state={card.steps[start]?.state ?? "proposed"}
                chips={chips}
                names={names}
                reported={reported}
              />
            ) : (
              <StepItem
                key={`${proposal.steps[start]?.kind ?? ""}-${String(start)}`}
                step={proposal.steps[start] as AgentPlanStep}
                index={start}
                view={card.steps[start]}
                reported={reported}
                chips={chips}
                numbered={multi}
                titled={multi}
                names={names}
                steps={proposal.steps}
                earlier={proposal.steps.slice(0, start)}
                idBase={base}
                onDismissReveal={props.onDismissReveal}
              />
            ),
          )}
        </ol>

        <CardFooter
          card={card}
          steps={proposal.steps.length}
          confirmable={confirmable}
          minutes={minutes}
          typed={typed}
          onTyped={setTyped}
          required={required}
          inputField={inputField}
          input={input}
          onInput={setInput}
          idBase={base}
          reportsResult={!open}
          focusesResult={!open && !kept}
          onConfirm={confirm}
          onCancel={props.onCancel}
          onStop={props.onStop}
          onOpenScreen={props.onOpenScreen}
          trailing={
            <button
              className="qcms-acard__link"
              type="button"
              data-testid="qcms-acard-open"
              ref={openRef}
              onClick={() => {
                setOpen(true);
              }}
            >
              {t(multi ? "agent.card.open" : "agent.card.openOne")}
            </button>
          }
        />
      </article>

      {open ? (
        <AgentCardDialog
          proposal={proposal}
          card={card}
          names={names}
          reason={props.reason}
          minutes={minutes}
          confirmable={confirmable}
          typed={typed}
          onTyped={setTyped}
          required={required}
          inputField={inputField}
          input={input}
          onInput={setInput}
          idBase={`${base}-dialog`}
          onDismissReveal={props.onDismissReveal}
          onConfirm={confirm}
          onCancel={props.onCancel}
          onStop={props.onStop}
          onOpenScreen={
            props.onOpenScreen === undefined
              ? undefined
              : () => {
                  setOpen(false);
                  props.onOpenScreen?.();
                }
          }
          onClose={() => setOpen(false)}
        />
      ) : null}

      {open ? null : (
        <p className="qcms-visually-hidden" role="status">
          {live === undefined ? "" : t(live.key, live.params)}
        </p>
      )}
    </>
  );
}
