import { answerRejectionMessage } from "./answer-messages.ts";
import type { AnswerMessages, CodedRejection } from "./answer-messages.ts";
import { authorMessagesOf } from "./author-messages.ts";
import { comparisonFieldErrors, readingOperator } from "./comparisons.ts";
import type { AuthorMessages } from "./author-messages.ts";
import type { A2UIStepDocument } from "./A2UIStepRenderer.tsx";
import type { A2UIErrors } from "./field-context.tsx";
import { CONSENT_NODE_TYPE } from "./consent/consent-node.ts";
import { REPEAT_INSTANCE_NODE_TYPE } from "./repeat/repeat-node.ts";
import { REPEAT_ROW_NODE_TYPE } from "./repeat/repeat-table-node.ts";

/* The respondent-facing validation messages and error summary, shared by the portal and the admin's
   builder preview so a refusal reads the same in both. Wording is injected: each app owns its catalogue. */

export { comparisonFieldErrors, readingOperator };
export { answerRejectionMessage, DEFAULT_ANSWER_MESSAGES } from "./answer-messages.ts";
export type { AnswerMessages, CodedRejection } from "./answer-messages.ts";
export type { ComparisonFailure, ComparisonOperator, CompiledComparison } from "./comparisons.ts";

interface MutableNode {
  type: string;
  props?: Record<string, unknown>;
  children?: MutableNode | MutableNode[] | string;
}

function questionName(node: MutableNode): string | undefined {
  const name = node.props?.name;
  return typeof name === "string" ? name : undefined;
}

function forEachNode(node: MutableNode, visit: (node: MutableNode) => void): void {
  visit(node);
  const { children } = node;
  if (children === undefined || typeof children === "string") return;
  if (Array.isArray(children)) {
    for (const child of children) forEachNode(child, visit);
    return;
  }
  forEachNode(children, visit);
}

/** A question whose label is absent or blank, such as the honeypot, is not in the map. */
export function questionLabels(document: A2UIStepDocument): ReadonlyMap<string, string> {
  const labels = new Map<string, string>();
  forEachNode(document.root, (node) => {
    const name = questionName(node);
    if (name === undefined) return;
    const label = node.props?.label;
    if (typeof label !== "string") return;
    const trimmed = label.trim();
    if (trimmed !== "") labels.set(name, trimmed);
  });
  return labels;
}

/** Ordinals over the visible questions in document order, for a question with no label. */
export function questionPositions(
  document: A2UIStepDocument | null,
  visibleQuestions: readonly string[],
): ReadonlyMap<string, number> {
  const positions = new Map<string, number>();
  const record = (name: string): void => {
    if (!positions.has(name)) positions.set(name, positions.size + 1);
  };
  if (document === null) {
    for (const questionId of visibleQuestions) record(questionId);
    return positions;
  }
  const visible = new Set(visibleQuestions);
  forEachNode(document.root, (node) => {
    const name = questionName(node);
    if (name === undefined || !visible.has(name)) return;
    record(name);
  });
  return positions;
}

/**
 * The questions whose missing answer is an unticked consent box. A respondent cannot
 * tell that from a posted `false`, so both read the `requiredTrue` message (ADR-36).
 */
export function consentQuestions(document: A2UIStepDocument | null): ReadonlySet<string> {
  const names = new Set<string>();
  if (document === null) return names;
  forEachNode(document.root, (node) => {
    if (node.type !== CONSENT_NODE_TYPE) return;
    const name = questionName(node);
    if (name !== undefined) names.add(name);
  });
  return names;
}

/** The author-message key a missing answer reads, which consent moves off `required`. */
function missingKeyFor(consent: ReadonlySet<string>, questionId: string): string {
  return consent.has(questionId) ? "requiredTrue" : "required";
}

/** The author's messages, already resolved for the form's locale on each control node. */
export function questionMessages(document: A2UIStepDocument): ReadonlyMap<string, AuthorMessages> {
  const messages = new Map<string, AuthorMessages>();
  forEachNode(document.root, (node) => {
    const name = questionName(node);
    if (name === undefined) return;
    const authored = authorMessagesOf(node.props);
    if (authored !== undefined) messages.set(name, authored);
  });
  return messages;
}

/** An absent document yields an empty map, so callers need no special case. */
export function messagesOf(document: A2UIStepDocument | null): ReadonlyMap<string, AuthorMessages> {
  return document === null ? new Map() : questionMessages(document);
}

export function instanceLabels(document: A2UIStepDocument | null): ReadonlyMap<string, string> {
  const byField = new Map<string, string>();
  if (document === null) return byField;
  const walk = (node: MutableNode, label: string | undefined): void => {
    const labelled = node.type === REPEAT_INSTANCE_NODE_TYPE || node.type === REPEAT_ROW_NODE_TYPE;
    const own = labelled ? node.props?.label : undefined;
    const scope = typeof own === "string" ? own : label;
    const name = questionName(node);
    if (name !== undefined && scope !== undefined) byField.set(name, scope);
    const { children } = node;
    if (children === undefined || typeof children === "string") return;
    if (Array.isArray(children)) {
      for (const child of children) walk(child, scope);
      return;
    }
    walk(children, scope);
  };
  walk(document.root, undefined);
  return byField;
}

/** A refused answer as the kernel coded it; its English `message` is never shown. */
export interface AnswerRejection extends CodedRejection {
  /** The kernel's constraint name, which selects the author's message when there is one. */
  // eslint-disable-next-line sonarjs/no-redundant-optional
  readonly constraint?: string | undefined;
}

/** Only string and number values survive, so a hostile detail cannot reach a template. */
export function rejectionParams(
  raw: unknown,
): Readonly<Record<string, string | number>> | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const params: Record<string, string | number> = {};
  for (const [name, value] of Object.entries(raw)) {
    if (typeof value === "string" || (typeof value === "number" && Number.isFinite(value))) {
      params[name] = value;
    }
  }
  return params;
}

/** One entry of the kernel's `errors` list, read as untrusted. */
export function codedRejectionOf(entry: unknown): AnswerRejection | undefined {
  if (typeof entry !== "object" || entry === null) return undefined;
  const { constraint, code, params } = entry as {
    constraint?: unknown;
    code?: unknown;
    params?: unknown;
  };
  return {
    constraint: typeof constraint === "string" ? constraint : undefined,
    code: typeof code === "string" && code !== "" ? code : undefined,
    params: rejectionParams(params),
  };
}

/** The first entry only: one message per field, and the kernel lists constraints in definition order. */
export function firstAnswerRejection(details: unknown): AnswerRejection | undefined {
  if (typeof details !== "object" || details === null) return undefined;
  const errors = (details as { errors?: unknown }).errors;
  if (!Array.isArray(errors)) return undefined;
  return codedRejectionOf(errors[0]);
}

/** The label one option of a field's group shows on this step, or `undefined`. */
export function optionLabelIn(
  document: A2UIStepDocument | null,
  field: string,
  optionId: string,
): string | undefined {
  if (document === null) return undefined;
  let label: string | undefined;
  forEachNode(document.root, (node) => {
    if (label !== undefined || questionName(node) !== field) return;
    const { children } = node;
    if (!Array.isArray(children)) return;
    const option = children.find((child) => child.props?.value === optionId);
    const text = option?.props?.label;
    if (typeof text === "string" && text.trim() !== "") label = text.trim();
  });
  return label;
}

/** The host's wording for a refused answer on `field`, naming a standalone option as the step does. */
export function refusedAnswerMessage(
  rejection: AnswerRejection | undefined,
  messages: AnswerMessages,
  language: string,
  document: A2UIStepDocument | null,
  field: string,
): string {
  const optionId = rejection?.params?.["optionId"];
  const label = typeof optionId === "string" ? optionLabelIn(document, field, optionId) : undefined;
  return answerRejectionMessage(rejection, messages, language, label);
}

const AUTHORABLE_KEYS: Readonly<Record<keyof AuthorMessages, true>> = {
  required: true,
  requiredTrue: true,
  minLength: true,
  maxLength: true,
  pattern: true,
  min: true,
  max: true,
  integer: true,
  decimalPlaces: true,
  minSelected: true,
  maxSelected: true,
  exclusive: true,
};

function isAuthoredKey(key: string): key is keyof AuthorMessages {
  return Object.hasOwn(AUTHORABLE_KEYS, key);
}

export function authorMessageFor(
  messages: AuthorMessages | undefined,
  constraint: string | undefined,
): string | undefined {
  if (messages === undefined || constraint === undefined) return undefined;
  if (!isAuthoredKey(constraint)) return undefined;
  const message = messages[constraint];
  return message === undefined || message === "" ? undefined : message;
}

export interface ErrorSummaryEntry {
  readonly questionId: string;
  readonly message: string;
}

/** The app's wording for the summary sentences. */
export interface ErrorSummaryText {
  readonly missingRequired: string;
  readonly missingRequiredNamed: (label: string) => string;
  /** An unticked consent box, worded as the kernel words a posted `false`. */
  readonly consentRequired: string;
  readonly positional: (position: number, message: string) => string;
  readonly namedCustom: (label: string, message: string) => string;
  readonly inInstance: (instance: string, message: string) => string;
}

function unlabelledMessage(
  text: ErrorSummaryText,
  position: number | undefined,
  body: string,
): string {
  if (position === undefined) return body;
  return text.positional(position, body);
}

/** Prefixes an entry with its instance's label inside a repeating group; the identity otherwise. */
function withInstance(
  text: ErrorSummaryText,
  instances: ReadonlyMap<string, string>,
  field: string,
  message: string,
): string {
  const instance = instances.get(field);
  if (instance === undefined) return message;
  return text.inInstance(instance, message);
}

/** `missing` in the API's order, which is document order, so the links read as the fields do. */
export function missingRequiredEntries(
  text: ErrorSummaryText,
  document: A2UIStepDocument | null,
  missing: readonly string[],
  visibleQuestions: readonly string[],
): readonly ErrorSummaryEntry[] {
  if (missing.length === 0) return [];
  const labels = document === null ? undefined : questionLabels(document);
  const messages = messagesOf(document);
  const positions = questionPositions(document, visibleQuestions);
  const instances = instanceLabels(document);
  const consent = consentQuestions(document);
  return missing.map((questionId) => {
    const label = labels?.get(questionId);
    const isConsent = consent.has(questionId);
    const authored = authorMessageFor(messages.get(questionId), missingKeyFor(consent, questionId));
    const body = authored ?? (isConsent ? text.consentRequired : text.missingRequired);
    let message: string;
    if (label === undefined) {
      message = unlabelledMessage(text, positions.get(questionId), body);
    } else if (authored === undefined && !isConsent) {
      message = text.missingRequiredNamed(label);
    } else {
      message = text.namedCustom(label, body);
    }
    return { questionId, message: withInstance(text, instances, questionId, message) };
  });
}

/** Entries in the order the refusals were recorded; each per-field message is already resolved. */
export function errorSummaryEntries(
  text: ErrorSummaryText,
  document: A2UIStepDocument | null,
  errors: A2UIErrors,
  visibleQuestions: readonly string[],
): readonly ErrorSummaryEntry[] {
  const entries = Object.entries(errors).filter(([, message]) => message !== undefined);
  if (entries.length === 0) return [];
  const labels = document === null ? undefined : questionLabels(document);
  const positions = questionPositions(document, visibleQuestions);
  const instances = instanceLabels(document);
  return entries.map(([questionId, message]) => {
    const label = labels?.get(questionId);
    const body = message as string;
    const named =
      label === undefined
        ? unlabelledMessage(text, positions.get(questionId), body)
        : text.namedCustom(label, body);
    return { questionId, message: withInstance(text, instances, questionId, named) };
  });
}

export function missingOnStep(
  missingRequired: readonly string[],
  visibleQuestions: readonly string[],
  errors: A2UIErrors,
): readonly string[] {
  if (missingRequired.length === 0) return [];
  const visible = new Set(visibleQuestions);
  return [...new Set(missingRequired)].filter(
    (questionId) => visible.has(questionId) && !Object.hasOwn(errors, questionId),
  );
}

export function requiredFieldErrors(
  text: Pick<ErrorSummaryText, "missingRequired" | "consentRequired">,
  document: A2UIStepDocument | null,
  missing: readonly string[],
): Readonly<Record<string, string>> {
  const messages = messagesOf(document);
  const consent = consentQuestions(document);
  const resolved: Record<string, string> = {};
  for (const questionId of missing) {
    resolved[questionId] =
      authorMessageFor(messages.get(questionId), missingKeyFor(consent, questionId)) ??
      (consent.has(questionId) ? text.consentRequired : text.missingRequired);
  }
  return resolved;
}

export function orderedEntries(
  entries: readonly ErrorSummaryEntry[],
  visibleQuestions: readonly string[],
): readonly ErrorSummaryEntry[] {
  const order = new Map(visibleQuestions.map((questionId, index) => [questionId, index]));
  return entries
    .map((entry, index) => ({ entry, index, rank: order.get(entry.questionId) ?? order.size }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((row) => row.entry);
}

/** Refusals on a step the respondent has left, or on a question a branch has hidden, are not on screen. */
export function refusalsOnStep(
  errors: A2UIErrors,
  visibleQuestions: readonly string[],
): A2UIErrors {
  const visible = new Set(visibleQuestions);
  const narrowed: Record<string, string> = {};
  for (const [questionId, message] of Object.entries(errors)) {
    if (message !== undefined && visible.has(questionId)) narrowed[questionId] = message;
  }
  return narrowed;
}

/** `missing` is already narrowed, so a refused question is reported once, with the kernel's message. */
export function stepSummaryEntries(
  text: ErrorSummaryText,
  document: A2UIStepDocument | null,
  refused: A2UIErrors,
  missing: readonly string[],
  visibleQuestions: readonly string[],
): readonly ErrorSummaryEntry[] {
  return orderedEntries(
    [
      ...errorSummaryEntries(text, document, refused, visibleQuestions),
      ...missingRequiredEntries(text, document, missing, visibleQuestions),
    ],
    visibleQuestions,
  );
}
