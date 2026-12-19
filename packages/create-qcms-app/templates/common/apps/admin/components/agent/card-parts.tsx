"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { AssistMark } from "@/components/forms/assist-mark";
import { HelpTip } from "@/components/help-tip";
import { Button } from "@/components/kit";
import type { AgentPlanStep } from "@/lib/forms/assist-stream";
import { copyMintedUrl, downloadMintedLinks, linkExpiryInstant } from "@/lib/forms/links";
import {
  createdHref,
  displayText,
  hasIrreversibleStep,
  isProductionStep,
  productionSentence,
  stepArguments,
  stepConsequences,
  stepHelp,
  stepQuestionName,
  stepTitle,
  type PlanNames,
  type StepArgumentLine,
} from "@/lib/agent/card-copy";
import { environmentLabel } from "@/lib/environment";
import { isInstant } from "@/lib/i18n/format";
import { OperatorDateTime } from "@/components/operator-time";
import { focusPostAction } from "@/lib/ops/post-action-focus";
import type { TypedGate } from "@/lib/agent/card-copy";
import { plainQuote, REASON_CHARS } from "@/lib/agent/reason";
import {
  resultLine,
  STEP_STATE_WORDS,
  type AgentCardView,
  type AgentStepState,
  type AgentStepView,
  type ReportedResults,
  type StepReveal,
} from "@/lib/agent/plan-state";
import { t, tPlural, type MessageKey } from "@/lib/i18n/en";

import { ApplyDraftDetail } from "./apply-draft-detail";
import { DefinitionDetail } from "./definition-detail";

/* Proposal consequences must come from trusted step data; model prose cannot weaken the screen's own
   confirmation requirements. */

const DEFINITION_ARGUMENT = "definition";

/* The kinds whose `definition` argument is a question definition rather than a form draft. */
const QUESTION_DEFINITION_KINDS: readonly string[] = ["question.create", "question.saveDraft"];

export function stepIcon(state: AgentStepState): React.ReactElement {
  const common = {
    className: "qcms-acard__icon",
    viewBox: "0 0 18 18",
    "aria-hidden": true,
  } as const;
  switch (state) {
    case "done":
      return (
        <svg {...common} focusable="false">
          <circle cx="9" cy="9" r="8" fill="currentColor" />
          <path
            d="M5 9.5l2.5 2.5L13 6.5"
            stroke="var(--color-surface)"
            strokeWidth="2"
            fill="none"
          />
        </svg>
      );
    case "failed":
      return (
        <svg {...common} focusable="false">
          <circle cx="9" cy="9" r="8" fill="currentColor" />
          <path d="M6 6l6 6M12 6l-6 6" stroke="var(--color-surface)" strokeWidth="2" fill="none" />
        </svg>
      );
    case "running":
      return (
        <svg {...common} focusable="false">
          <circle
            cx="9"
            cy="9"
            r="7"
            stroke="currentColor"
            strokeWidth="2"
            fill="none"
            opacity="0.3"
          />
          <path d="M9 2a7 7 0 0 1 7 7" stroke="currentColor" strokeWidth="2" fill="none" />
        </svg>
      );
    case "pending-approval":
      return (
        <svg {...common} focusable="false">
          <circle cx="9" cy="9" r="7" stroke="currentColor" strokeWidth="2" fill="none" />
          <path d="M9 5v4.5l3 1.8" stroke="currentColor" strokeWidth="2" fill="none" />
        </svg>
      );
    case "not-run":
      return (
        <svg {...common} focusable="false">
          <path d="M4 9h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case "cancelled":
      return (
        <svg {...common} focusable="false">
          <path d="M4.5 13.5l9-9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case "expired":
      return (
        <svg {...common} focusable="false">
          <path d="M9 4v6.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <circle cx="9" cy="13.5" r="1.2" fill="currentColor" />
        </svg>
      );
    // An outlined circle beside a step reads as a radio button nobody can pick.
    default:
      return (
        <svg {...common} focusable="false">
          <circle cx="9" cy="9" r="3.5" fill="currentColor" />
        </svg>
      );
  }
}

export function reportedResults(card: AgentCardView): ReportedResults {
  const reported: Record<number, NonNullable<AgentStepView["result"]>> = {};
  for (const [index, step] of card.steps.entries()) {
    if (step.result !== undefined) reported[index] = step.result;
  }
  return reported;
}

function EnvironmentLine({ step }: { readonly step: AgentPlanStep }): React.ReactElement {
  const production = isProductionStep(step);
  return (
    <span className="qcms-acard__arg">
      <span className="qcms-acard__arg-label">{t("agent.card.environmentLabel")}</span>{" "}
      <span>
        <span className="qcms-envchip" data-kind={production ? "prod" : "nonprod"}>
          {environmentLabel(step.environment)}
        </span>
        {production ? (
          <>
            {t("list.separator")}
            <span className="qcms-acard__label">{productionSentence(step)}</span>
          </>
        ) : null}
      </span>
    </span>
  );
}

/* A bearer address is written on the screen, never into an announcement: the live region below carries
   the outcome of a copy in words and nothing else. */
function RevealBlock({
  reveal,
  formId,
  idBase,
  index,
  onDismiss,
}: {
  readonly reveal: StepReveal;
  readonly formId: string;
  readonly idBase: string;
  readonly index: number;
  readonly onDismiss: (() => void) | undefined;
}): React.ReactElement {
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState(false);
  const asked = useRef(false);
  const hideRef = useRef<HTMLSpanElement>(null);
  const keepRef = useRef<HTMLSpanElement>(null);
  const base = `${idBase}-${String(index)}-reveal`;
  const secret = typeof reveal === "string" ? reveal : undefined;
  const links = typeof reveal === "string" ? [] : reveal;
  const count = secret === undefined ? links.length : 1;

  // The question takes focus on its keeping answer, so the answer that cannot be undone is never the
  // one a second keypress lands on.
  useEffect(() => {
    if (asking) {
      asked.current = true;
      return focusPostAction(keepRef.current?.querySelector("button") ?? null);
    }
    if (!asked.current) return undefined;
    asked.current = false;
    return focusPostAction(hideRef.current?.querySelector("button") ?? null);
  }, [asking]);

  const copy = useCallback((url: string) => {
    void copyMintedUrl(url).then(
      (key) => {
        setNote(t(key));
      },
      () => {
        setNote(t("forms.links.copyFailed"));
      },
    );
  }, []);

  return (
    <div
      className="qcms-acard__reveal"
      role="group"
      aria-labelledby={`${base}-title`}
      data-testid="qcms-acard-reveal"
    >
      <p className="qcms-acard__label" id={`${base}-title`}>
        {secret === undefined
          ? tPlural("agent.card.reveal.links.one", "agent.card.reveal.links.other", links.length)
          : t("agent.card.revealOnce")}
      </p>

      {secret === undefined ? (
        <>
          <p>{t("agent.card.reveal.links.note")}</p>
          <ul
            className="qcms-acard__reveal-list"
            aria-labelledby={`${base}-title`}
            data-testid="qcms-acard-reveal-list"
            tabIndex={0}
          >
            {links.map((link, at) => (
              <li key={link.linkId}>
                <code className="qcms-link-url">{link.url}</code>
                <Button
                  variant="secondary"
                  size="sm"
                  onPress={() => {
                    copy(link.url);
                  }}
                >
                  <span className="qcms-visually-hidden">
                    {t("agent.card.reveal.copyNumbered", { number: at + 1 })}
                  </span>
                  <span aria-hidden="true">{t("agent.card.reveal.copy")}</span>
                </Button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <code>{secret}</code>
      )}

      {!asking ? null : (
        <p className="qcms-acard__label" data-testid="qcms-acard-reveal-ask">
          {tPlural("agent.card.reveal.dismissAsk.one", "agent.card.reveal.dismissAsk.other", count)}
        </p>
      )}

      <div className="qcms-acard__reveal-controls">
        {secret !== undefined ? null : (
          <Button
            variant="secondary"
            size="sm"
            onPress={() => {
              downloadMintedLinks(formId, links);
            }}
          >
            {tPlural("agent.card.reveal.csv.one", "agent.card.reveal.csv.other", links.length)}
          </Button>
        )}
        {onDismiss === undefined || asking ? null : (
          <span ref={hideRef}>
            <Button
              variant="ghost"
              size="sm"
              onPress={() => {
                setAsking(true);
              }}
            >
              {t("agent.card.reveal.dismiss")}
            </Button>
          </span>
        )}
        {onDismiss === undefined || !asking ? null : (
          <>
            <span ref={keepRef}>
              <Button
                variant="secondary"
                size="sm"
                onPress={() => {
                  setAsking(false);
                }}
              >
                {t("agent.card.reveal.dismissKeep")}
              </Button>
            </span>
            <Button variant="danger" size="sm" onPress={onDismiss}>
              {t("agent.card.reveal.dismissFinal")}
            </Button>
          </>
        )}
      </div>

      {onDismiss === undefined || asking ? null : (
        <p>
          {tPlural(
            "agent.card.reveal.dismissHint.one",
            "agent.card.reveal.dismissHint.other",
            count,
          )}
        </p>
      )}

      <p aria-live="polite" data-testid="qcms-acard-reveal-note">
        {note}
      </p>
    </div>
  );
}

function dismissHandler(
  onDismissReveal: ((index: number) => void) | undefined,
  index: number,
): (() => void) | undefined {
  if (onDismissReveal === undefined) return undefined;
  return () => {
    onDismissReveal(index);
  };
}

export interface StepItemProps {
  readonly step: AgentPlanStep;
  readonly index: number;
  readonly view: AgentStepView | undefined;
  readonly reported: ReportedResults;
  readonly chips: boolean;
  readonly numbered: boolean;
  readonly names?: PlanNames;
  /** The whole plan, so a title can name what an earlier step will make. */
  readonly steps?: readonly AgentPlanStep[];
  /** A single-step dialog titles itself with the step, so the step does not repeat it. */
  readonly titled?: boolean;
  /** The steps listed above this one, which have already said what they do; none when it is shown alone. */
  readonly earlier?: readonly AgentPlanStep[];
  readonly idBase: string;
  readonly onDismissReveal?: ((index: number) => void) | undefined;
  /** The review dialog's page for this step: every argument as it will be sent, nothing left out. */
  readonly full?: boolean;
}

/* What a safe, editable step does is help beside its title, not a line under every such step. */
function StepHelp({
  step,
  title,
}: {
  readonly step: AgentPlanStep;
  readonly title: string;
}): React.ReactElement | null {
  const help = stepHelp(step);
  if (help.length === 0) return null;
  return (
    <>
      {" "}
      <HelpTip label={title}>{help.join(" ")}</HelpTip>
    </>
  );
}

/* A plan that does one thing to twenty subjects says what that thing does once, on the first. */
function StepEffects({
  step,
  earlier,
  full = false,
}: {
  readonly step: AgentPlanStep;
  readonly earlier: readonly AgentPlanStep[];
  readonly full?: boolean;
}): React.ReactElement | null {
  const said = new Set(earlier.flatMap((before) => stepConsequences(before)));
  const consequences = [
    ...stepConsequences(step).filter((sentence) => !said.has(sentence)),
    ...(full ? stepHelp(step) : []),
    ...(step.handOff ? [t("agent.card.handOffHint")] : []),
  ];
  if (consequences.length === 0) return null;
  return (
    <ul className="qcms-acard__effects">
      {consequences.map((sentence) => (
        <li key={sentence}>{sentence}</li>
      ))}
    </ul>
  );
}

/* A step still waiting has no state to draw, so its number takes the place of the dot. */
function StepGutter({
  state,
  number,
  titled,
}: {
  readonly state: AgentStepState;
  readonly number: number | undefined;
  /** A step with no title row and nothing to report yet draws nothing: a lone dot marks nothing. */
  readonly titled: boolean;
}): React.ReactElement | null {
  if (!titled && state === "proposed") return null;
  if (number === undefined) return stepIcon(state);
  return (
    <span className="qcms-acard__num" aria-hidden="true">
      {number}
    </span>
  );
}

/* Said once: in the gutter for the eye, and here for a screen reader or once a state icon holds the gutter. */
function StepNumber({
  number,
  hidden,
}: {
  readonly number: number | undefined;
  readonly hidden: boolean;
}): React.ReactElement | null {
  if (number === undefined) return null;
  const text = `${String(number)}. `;
  return hidden ? <span className="qcms-visually-hidden">{text}</span> : <>{text}</>;
}

const NO_STEPS: readonly AgentPlanStep[] = [];

/* Publishing or creating seven questions is one decision made seven times over, so a run of them
   reads as one row that names each, and the review dialog keeps every step in full. A run folds
   only while its steps stand together: once one is running or has failed, each is shown on its
   own so the odd one out can be seen. */
const FOLDED_TITLES: Readonly<Record<string, MessageKey>> = {
  "question.publish": "agent.card.question.publishMany.title",
  "question.create": "agent.card.question.createMany.title",
};
const FOLD_FROM = 3;
const FOLDED_STATES: readonly AgentStepState[] = ["proposed", "done"];

export interface StepRow {
  readonly start: number;
  readonly length: number;
}

function folds(view: AgentStepView | undefined, state: AgentStepState): boolean {
  return (
    (view?.state ?? "proposed") === state &&
    view?.message === undefined &&
    (view?.issues ?? []).length === 0
  );
}

export function stepRows(
  steps: readonly AgentPlanStep[],
  views: readonly (AgentStepView | undefined)[],
): readonly StepRow[] {
  const rows: StepRow[] = [];
  let index = 0;
  while (index < steps.length) {
    const state = views[index]?.state ?? "proposed";
    let end = index;
    const kind = steps[index]?.kind ?? "";
    if (kind in FOLDED_TITLES && FOLDED_STATES.includes(state)) {
      while (
        end < steps.length &&
        steps[end]?.kind === kind &&
        steps[end]?.environment === steps[index]?.environment &&
        folds(views[end], state)
      ) {
        end += 1;
      }
    }
    const length = end - index >= FOLD_FROM ? end - index : 1;
    rows.push({ start: index, length });
    index += length;
  }
  return rows;
}

export function StepRun({
  row,
  steps,
  state,
  chips,
  names,
  reported,
}: {
  readonly row: StepRow;
  readonly steps: readonly AgentPlanStep[];
  readonly state: AgentStepState;
  readonly chips: boolean;
  readonly names: PlanNames;
  readonly reported: ReportedResults;
}): React.ReactElement {
  const run = steps.slice(row.start, row.start + row.length);
  const first = run[0] as AgentPlanStep;
  const range = `${String(row.start + 1)}-${String(row.start + row.length)}`;
  const word = t(STEP_STATE_WORDS[state]);
  const title = t(FOLDED_TITLES[first.kind] ?? "agent.card.question.publishMany.title", {
    count: row.length,
  });
  const inGutter = state === "proposed";
  return (
    <li className="qcms-acard__step" data-s={state} data-titled="true" data-run="true">
      <StepGutter state={state} number={inGutter ? row.start + 1 : undefined} titled />
      <span className="qcms-acard__what">
        {inGutter ? <span className="qcms-visually-hidden">{`${range}. `}</span> : `${range}. `}
        {title}
        <StepHelp step={first} title={title} />
      </span>
      {chips ? (
        <span className="qcms-acard__state" data-s={state}>
          {word}
        </span>
      ) : (
        <span className="qcms-visually-hidden">{word}</span>
      )}
      <ul className="qcms-acard__run">
        {run.map((step, at) => {
          const question =
            step.kind === "question.create"
              ? (displayText(
                  (step.args[DEFINITION_ARGUMENT] as { readonly label?: unknown } | undefined)
                    ?.label,
                ) ?? stepQuestionName(step, steps, names, reported))
              : stepQuestionName(step, steps, names, reported);
          const version = step.args["version"];
          return (
            <li key={`${String(row.start + at)}:${question}`}>
              {typeof version === "number" && version !== 1
                ? t("agent.card.question.publishMany.version", { question, version })
                : question}
            </li>
          );
        })}
      </ul>
      <StepEffects step={first} earlier={steps.slice(0, row.start)} />
    </li>
  );
}

/** Where `name` stands whole in `text`: not run into a word or number on either side. */
function wholeAt(text: string, name: string): readonly number[] {
  const found: number[] = [];
  if (name === "") return found;
  for (let at = text.indexOf(name); at !== -1; at = text.indexOf(name, at + 1)) {
    const before = text.slice(0, at);
    const after = text.slice(at + name.length);
    if (!/[\p{L}\p{N}]$/u.test(before) && !/^[\p{L}\p{N}]/u.test(after)) found.push(at);
  }
  return found;
}

/**
 * Whether the title names this line's subject on its own. A name met only inside a longer name
 * on another line, the form "Contact" inside the question "Contact email", is not named by it.
 */
function namedByTitle(
  line: StepArgumentLine,
  title: string,
  lines: readonly StepArgumentLine[],
): boolean {
  if (line.name === "version") return title.toLowerCase().includes(`version ${line.value}`);
  if (line.id === undefined && line.fromStep === undefined) return false;
  const covered = new Set<number>();
  for (const other of lines) {
    if (other === line || other.value === line.value || !other.value.includes(line.value)) continue;
    for (const start of wholeAt(title, other.value)) {
      for (const inner of wholeAt(other.value, line.value)) covered.add(start + inner);
    }
  }
  return wholeAt(title, line.value).some((at) => !covered.has(at));
}

function CreatedLink({ href }: { readonly href: string | undefined }): React.ReactElement | null {
  if (href === undefined) return null;
  return (
    <p className="qcms-acard__note">
      <a className="qcms-acard__link" href={href}>
        {t("agent.card.openCreated")}
      </a>
    </p>
  );
}

function StepIssues({
  issues,
}: {
  readonly issues: AgentStepView["issues"];
}): React.ReactElement | null {
  if (issues === undefined || issues.length === 0) return null;
  return (
    <ul className="qcms-acard__advisory" data-testid="qcms-acard-step-issues">
      {issues.map((issue, at) => (
        <li key={`${issue.code}:${String(at)}`} data-issue-code={issue.code}>
          {issue.path === undefined || issue.path === ""
            ? issue.message
            : `${issue.path}: ${issue.message}`}
        </li>
      ))}
    </ul>
  );
}

export function StepItem({
  step,
  index,
  view,
  reported,
  chips,
  numbered,
  titled = true,
  names,
  steps,
  earlier = NO_STEPS,
  idBase,
  onDismissReveal,
  full = false,
}: StepItemProps): React.ReactElement {
  const state = view?.state ?? "proposed";
  const word = t(STEP_STATE_WORDS[state]);
  const href = createdHref(step, view?.result);
  // A form draft is already shown as a diff and two advisory lists; a question definition
  // gets its own field-by-field rendering rather than one line of JSON.
  const readable = QUESTION_DEFINITION_KINDS.includes(step.kind);
  const lines = stepArguments(step, reported, names)
    // A definition shown field by field, or as a diff and two advisory lists, is not
    // also shown as a line of JSON.
    .filter((line) => line.name !== DEFINITION_ARGUMENT || !(readable || step.draft !== undefined));
  // An id nobody can read names nothing: the title above says which subject this is, and the
  // ids line under the step keeps the id for support.
  const title = stepTitle(step, reported, steps, names);
  const inGutter = numbered && titled && state === "proposed";
  // A subject the title has just named is not named again on the line under it.
  // A single-step card carries this title in its head, so the subject is named there either way.
  const body = lines.filter((line) => !line.idOnly && (full || !namedByTitle(line, title, lines)));
  return (
    <li className="qcms-acard__step" data-s={state} data-titled={String(titled)}>
      <StepGutter state={state} number={inGutter ? index + 1 : undefined} titled={titled} />
      {titled ? (
        <span className="qcms-acard__what">
          <StepNumber number={numbered ? index + 1 : undefined} hidden={inGutter} />
          {title}
          <StepHelp step={step} title={title} />
        </span>
      ) : null}
      {chips ? (
        <span className="qcms-acard__state" data-s={state}>
          {word}
        </span>
      ) : (
        <span className="qcms-visually-hidden">{word}</span>
      )}
      <p className="qcms-acard__args">
        {step.card.hideEnvironment === true ? null : <EnvironmentLine step={step} />}
        {body.map(argumentLine)}
      </p>
      <StepEffects step={step} earlier={earlier} full={full} />
      <IdentifierDetail lines={lines} title={title} all={full} />
      {readable ? (
        <DefinitionDetail definition={step.args[DEFINITION_ARGUMENT]} full={full} />
      ) : null}
      {step.draft === undefined ? null : (
        <ApplyDraftDetail draft={step.draft} id={`${idBase}-${String(index)}`} />
      )}
      {full ? <ExactDraft step={step} /> : null}
      {view?.message === undefined ? null : <p className="qcms-acard__note">{view.message}</p>}
      <StepIssues issues={view?.issues} />
      <CreatedLink href={href} />
      {view?.revealed === undefined ? null : (
        <RevealBlock
          reveal={view.revealed}
          formId={typeof step.args["formId"] === "string" ? step.args["formId"] : ""}
          idBase={idBase}
          index={index}
          onDismiss={dismissHandler(onDismissReveal, index)}
        />
      )}
    </li>
  );
}

/* An instant is read by a person, in their own zone and with the zone named, not as the argument's
   wire text. */
const INSTANT_ARGUMENTS: ReadonlySet<string> = new Set(["expiresAt"]);

function ArgumentValue({ line }: { readonly line: StepArgumentLine }): React.ReactElement {
  if (INSTANT_ARGUMENTS.has(line.name)) {
    const iso = linkExpiryInstant(line.value);
    if (isInstant(iso)) return <OperatorDateTime iso={iso} />;
  }
  return line.mono ? <code>{line.value}</code> : <span>{line.value}</span>;
}

function argumentLine(line: StepArgumentLine): React.ReactElement {
  return (
    <span key={line.name} className="qcms-acard__arg">
      <span className="qcms-acard__arg-label">{line.label}</span> <ArgumentValue line={line} />
    </span>
  );
}

/* An outline or a field-by-field reading leaves out what it has no line for. The review page shows
   the definition the step sends, whole, so nothing in it goes unseen before Confirm. */
const APPLY_DRAFT_KIND = "apply-draft";

function ExactDraft({ step }: { readonly step: AgentPlanStep }): React.ReactElement | null {
  const definition = step.args[DEFINITION_ARGUMENT] ?? step.draft?.definition;
  if (typeof definition !== "object" || definition === null) return null;
  // Only applying a draft sends the questions it adds; a draft save sends the definition alone.
  const added = step.kind === APPLY_DRAFT_KIND ? (step.draft?.newQuestions ?? []) : [];
  const sent = added.length === 0 ? definition : { definition, newQuestions: added };
  return (
    <div className="qcms-acard__exact" data-testid="qcms-acard-exact">
      <h3 className="qcms-acard__subhead">{t("agent.card.exact")}</h3>
      <pre tabIndex={0}>{JSON.stringify(sent, null, 2)}</pre>
    </div>
  );
}

/* The card names its subject by title; the id behind that title sits under it, small, for support. */
function IdentifierDetail({
  lines,
  title,
  all,
}: {
  readonly lines: readonly StepArgumentLine[];
  readonly title: string;
  readonly all: boolean;
}): React.ReactElement | null {
  // A workspace is named on the line above, and a subject the title names is already found by
  // that name: neither id helps anyone decide.
  const ids = lines.filter(
    (line) =>
      line.id !== undefined &&
      (all ||
        // A workspace the proposal carries no name for has no line above, so its id is kept.
        ((line.name !== "workspaceId" || line.idOnly) &&
          !(line.value !== line.id && title.includes(line.value)))),
  );
  if (ids.length === 0) return null;
  return (
    <p className="qcms-acard__ids" data-testid="qcms-acard-ids">
      {ids.map((line) => (
        <span key={line.name}>
          {line.label} <code>{line.id}</code>
        </span>
      ))}
    </p>
  );
}

export function IrreversibleBand({
  steps,
}: {
  readonly steps: readonly AgentPlanStep[];
}): React.ReactElement | null {
  if (!hasIrreversibleStep(steps)) return null;
  return (
    <p className="qcms-acard__band" data-kind="irreversible">
      {t("agent.card.band.irreversible")}
    </p>
  );
}

export function ReasonBlock({
  reason,
}: {
  readonly reason: string | undefined;
}): React.ReactElement | null {
  const quoted = plainQuote(reason, REASON_CHARS);
  if (quoted === undefined) return null;
  return (
    <div className="qcms-acard__reason">
      <span>
        <AssistMark size={16} decorative />
        {t("agent.card.reasonLabel")}
      </span>
      <q>{quoted}</q>
    </div>
  );
}

export interface CardFooterProps {
  readonly card: AgentCardView;
  readonly steps: number;
  readonly confirmable: boolean;
  readonly minutes: number;
  readonly typed: string;
  readonly onTyped: (value: string) => void;
  readonly required: TypedGate | undefined;
  /** The argument the person types here, echoed in full above Confirm so nothing hides. */
  readonly inputField: string | undefined;
  readonly input: string;
  readonly onInput: (value: string) => void;
  readonly idBase: string;
  /** Only the view the operator is looking at reports the outcome. */
  readonly reportsResult: boolean;
  /** A card that has just settled takes focus to its outcome; a kept one reported it already. */
  readonly focusesResult: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
  readonly onStop: () => void;
  readonly onOpenScreen?: (() => void) | undefined;
  readonly leading?: ReactNode;
  readonly trailing?: ReactNode;
}

function TypedField({
  idBase,
  gate,
  typed,
  onTyped,
}: {
  readonly idBase: string;
  readonly gate: TypedGate;
  readonly typed: string;
  readonly onTyped: (value: string) => void;
}): React.ReactElement {
  const whole = gate.expected === gate.value;
  return (
    <div className="qcms-field qcms-acard__typed">
      <label className="qcms-field__label" htmlFor={`${idBase}-typed`}>
        {whole ? t("agent.card.typed.wholeLabel") : t("agent.card.typed.label")}
      </label>
      <input
        aria-describedby={`${idBase}-typed-hint`}
        className="qcms-input qcms-input--mono"
        id={`${idBase}-typed`}
        value={typed}
        onChange={(event) => onTyped(event.target.value)}
      />
      <p className="qcms-field__hint" id={`${idBase}-typed-hint`}>
        {whole
          ? t("agent.card.typed.wholeHint", { value: gate.value })
          : t("agent.card.typed.hint", { token: gate.expected, value: gate.value })}
      </p>
    </div>
  );
}

export function CardFooter(props: CardFooterProps): React.ReactElement {
  const { card, idBase, steps } = props;
  const waiting = card.state === "proposed";
  const multi = steps > 1;
  // Hold the line's identity to the card it was read from; a fresh object each render would
  // move focus off whatever the operator is typing in.
  const settled = useMemo(() => resultLine(card), [card]);
  const resultRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (settled !== undefined && props.focusesResult) resultRef.current?.focus();
  }, [props.focusesResult, settled]);

  return (
    <footer className="qcms-acard__foot">
      {props.inputField === undefined || !waiting ? null : (
        <div className="qcms-field qcms-acard__typed">
          <label className="qcms-field__label" htmlFor={`${idBase}-input`}>
            {t("agent.card.typedInput.url")}
          </label>
          <input
            aria-describedby={`${idBase}-input-hint`}
            className="qcms-input"
            data-testid="qcms-acard-typed-input"
            id={`${idBase}-input`}
            type="url"
            inputMode="url"
            value={props.input}
            onChange={(event) => props.onInput(event.target.value)}
          />
          <p className="qcms-field__hint" id={`${idBase}-input-hint`}>
            {t("agent.card.typedInput.url.hint")}
          </p>
        </div>
      )}

      {props.inputField === undefined || !waiting || props.input.trim() === "" ? null : (
        <p className="qcms-acard__echo" data-testid="qcms-acard-typed-echo">
          <span className="qcms-acard__echo-label">{t("agent.card.typedInput.echo")}</span>
          <span className="qcms-acard__echo-value" data-testid="qcms-acard-typed-echo-value">
            {props.input.trim()}
          </span>
        </p>
      )}

      {props.required === undefined || !waiting ? null : (
        <TypedField
          idBase={idBase}
          gate={props.required}
          typed={props.typed}
          onTyped={props.onTyped}
        />
      )}

      {props.leading}

      {card.state === "running" ? (
        <Button variant="secondary" size="md" isDisabled={card.stopping} onPress={props.onStop}>
          {t(card.stopping ? "agent.card.stopping" : "agent.card.stop")}
        </Button>
      ) : null}

      {waiting || card.state === "expired" ? (
        <Button
          variant="primary"
          size="md"
          isDisabled={!props.confirmable}
          onPress={props.onConfirm}
        >
          {multi ? t("agent.card.confirmAll", { count: steps }) : t("agent.card.confirm")}
        </Button>
      ) : null}

      {waiting ? (
        <Button variant="ghost" size="md" onPress={props.onCancel}>
          {t("agent.card.cancel")}
        </Button>
      ) : null}

      {props.trailing}

      {!multi && props.onOpenScreen !== undefined ? (
        <button className="qcms-acard__link" type="button" onClick={props.onOpenScreen}>
          {t("agent.card.openScreen")}
        </button>
      ) : null}

      {waiting ? (
        <span className="qcms-acard__expiry">
          {tPlural("agent.card.expiresIn.one", "agent.card.expiresIn.other", props.minutes)}
        </span>
      ) : null}

      {card.state === "expired" ? (
        <span className="qcms-acard__expiry">{t("agent.card.expiredAsk")}</span>
      ) : null}

      {settled === undefined || !props.reportsResult ? null : (
        <p className="qcms-acard__result" id={`${idBase}-result`} tabIndex={-1} ref={resultRef}>
          {t(settled.key, settled.params)}
        </p>
      )}
    </footer>
  );
}
