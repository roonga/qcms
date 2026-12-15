/** Allow only IDs, turn text and typed filters; extra fields could smuggle context content into the API request. */

import { EDIT_OUTCOMES as EDIT_OUTCOMES_MIRROR } from "../agent/conversation-state.ts";
import { BUILDER_EDIT_OPS } from "../forms/assist-stream.ts";

export interface AssistTurnRelay {
  readonly role: "user" | "assistant";
  readonly content: string;
}

/** Scalars only: an object or an array is how content smuggles itself into this channel. */
export type AssistResultFields = Readonly<Record<string, string | number | boolean>>;

export interface AssistActionResultRelay {
  readonly role: "action-result";
  readonly proposalId: string;
  readonly steps: readonly {
    readonly kind: string;
    readonly outcome: string;
    readonly result?: AssistResultFields;
  }[];
}

export interface AssistEditResultRelay {
  readonly role: "edit-result";
  readonly edits: readonly { readonly op: string; readonly outcome: string }[];
}

export type AssistConversationRelay =
  AssistTurnRelay | AssistActionResultRelay | AssistEditResultRelay;

/* The panel's own wire mirrors rather than a third copy, so an op the panel can send is never
   one this relay silently drops. */
const EDIT_OPS: readonly string[] = BUILDER_EDIT_OPS;
const EDIT_OUTCOMES: readonly string[] = EDIT_OUTCOMES_MIRROR;
/** The API's per-turn edit cap; a longer list would be refused whole there. */
const EDITS_PER_TURN = 25;

function parseEditResult(entry: Record<string, unknown>): AssistEditResultRelay | undefined {
  const { edits } = entry;
  if (!Array.isArray(edits) || edits.length === 0 || edits.length > EDITS_PER_TURN) {
    return undefined;
  }
  const parsed: { op: string; outcome: string }[] = [];
  for (const edit of edits) {
    if (!isRecord(edit)) return undefined;
    const { op, outcome } = edit;
    if (typeof op !== "string" || !EDIT_OPS.includes(op)) return undefined;
    if (typeof outcome !== "string" || !EDIT_OUTCOMES.includes(outcome)) return undefined;
    parsed.push({ op, outcome });
  }
  return { role: "edit-result", edits: parsed };
}

const OUTCOMES: readonly string[] = [
  "done",
  "failed",
  "pending-approval",
  "not-run",
  "cancelled",
  "expired",
];

function parseResultFields(raw: unknown): AssistResultFields | undefined {
  if (!isRecord(raw)) return undefined;
  const fields: Record<string, string | number | boolean> = {};
  for (const [name, value] of Object.entries(raw)) {
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      fields[name] = value;
    }
  }
  return Object.keys(fields).length === 0 ? undefined : fields;
}

function parseActionResult(entry: Record<string, unknown>): AssistActionResultRelay | undefined {
  const { proposalId, steps } = entry;
  if (typeof proposalId !== "string" || proposalId === "" || !Array.isArray(steps)) {
    return undefined;
  }
  const parsed: AssistActionResultRelay["steps"][number][] = [];
  for (const step of steps) {
    if (!isRecord(step)) return undefined;
    const { kind, outcome } = step;
    if (typeof kind !== "string" || kind === "") return undefined;
    if (typeof outcome !== "string" || !OUTCOMES.includes(outcome)) return undefined;
    const result = parseResultFields(step["result"]);
    parsed.push({ kind, outcome, ...(result === undefined ? {} : { result }) });
  }
  return parsed.length === 0 ? undefined : { role: "action-result", proposalId, steps: parsed };
}

export interface AssistFiltersRelay {
  readonly version?: number;
  readonly from?: string;
  readonly to?: string;
  readonly flagged?: boolean;
}

export interface AssistParamsRelay {
  readonly formId?: string;
  readonly questionId?: string;
  readonly workspaceId?: string;
  readonly sessionId?: string;
  readonly version?: number;
  readonly filters?: AssistFiltersRelay;
}

function parseTurn(entry: Record<string, unknown>): AssistConversationRelay | undefined {
  const { role, content } = entry;
  if ((role === "user" || role === "assistant") && typeof content === "string") {
    return { role, content };
  }
  if (role === "edit-result") return parseEditResult(entry);
  if (role === "action-result") return parseActionResult(entry);
  return undefined;
}

export function parseAssistConversation(raw: unknown): readonly AssistConversationRelay[] {
  if (!Array.isArray(raw)) return [];
  const turns: AssistConversationRelay[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    const turn = parseTurn(entry);
    if (turn !== undefined) turns.push(turn);
  }
  return turns;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/u;

/** The viewer's own day, relayed only in that shape: it reaches the model's turn context. */
export function isDay(raw: unknown): raw is string {
  return typeof raw === "string" && DAY.test(raw);
}

const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/u;

/** The viewer's own instant, in the browser's own UTC spelling and nothing else. */
export function isViewerInstant(raw: unknown): raw is string {
  return typeof raw === "string" && INSTANT.test(raw);
}

const ZONE = /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+){0,2}$/u;

/** The zone the viewer reads a date and an instant in, held to the shape of an IANA name. */
export function isViewerZone(raw: unknown): raw is string {
  return typeof raw === "string" && raw.length <= 64 && ZONE.test(raw);
}

const ID_KEYS = ["formId", "questionId", "workspaceId", "sessionId"] as const;

export function parseAssistParams(raw: unknown): AssistParamsRelay | undefined {
  if (!isRecord(raw)) return undefined;
  const params: Record<string, unknown> = {};
  for (const key of ID_KEYS) {
    const value = raw[key];
    if (typeof value === "string") params[key] = value;
  }
  if (typeof raw["version"] === "number") params["version"] = raw["version"];
  const filters = parseAssistFilters(raw["filters"]);
  if (filters !== undefined) params["filters"] = filters;
  return params;
}

function parseAssistFilters(raw: unknown): AssistFiltersRelay | undefined {
  if (!isRecord(raw)) return undefined;
  const filters: Record<string, unknown> = {};
  if (typeof raw["version"] === "number") filters["version"] = raw["version"];
  if (typeof raw["from"] === "string") filters["from"] = raw["from"];
  if (typeof raw["to"] === "string") filters["to"] = raw["to"];
  if (typeof raw["flagged"] === "boolean") filters["flagged"] = raw["flagged"];
  return Object.keys(filters).length === 0 ? undefined : filters;
}

const FACT_KEYS = ["selection", "layout", "derivedTheme"] as const;

/** The builder's facts, relayed by key alone: the API's strict schemas are the gate. */
export function parseBuilderFacts(raw: unknown): Record<string, unknown> | undefined {
  if (!isRecord(raw)) return undefined;
  const facts: Record<string, unknown> = {};
  for (const key of FACT_KEYS) {
    if (isRecord(raw[key])) facts[key] = raw[key];
  }
  return Object.keys(facts).length === 0 ? undefined : facts;
}

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return typeof raw === "object" && raw !== null && !Array.isArray(raw);
}
