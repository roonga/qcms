import type { AgentProposal } from "../forms/assist-stream.ts";

import { displayText } from "./card-copy.ts";

/**
 * A form a create plan proposes, read from the plan's own draft step so the builder has something
 * to show before the form exists. Nothing here is fetched: a question the plan does not define is
 * known by its id alone.
 */

export interface OutlineQuestion {
  readonly questionId: string;
  /** Absent for a library question the plan pins without defining. */
  readonly label?: string;
  readonly type?: string;
  readonly required: boolean;
  /** The plan creates this question, so its label, type and requirement are the plan's own. */
  readonly proposed: boolean;
}

export type OutlineItem =
  | ({ readonly kind: "question" } & OutlineQuestion)
  | {
      readonly kind: "group";
      readonly groupId: string;
      readonly label?: string;
      readonly questions: readonly OutlineQuestion[];
    };

export interface OutlineStep {
  readonly stepId: string;
  readonly title?: string;
  readonly items: readonly OutlineItem[];
}

export interface ProposedFormOutline {
  readonly proposalId: string;
  readonly title?: string;
  readonly steps: readonly OutlineStep[];
}

const CREATE_KIND = "form.create";

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return typeof raw === "object" && raw !== null && !Array.isArray(raw);
}

function named<T extends object>(value: T, name: "label" | "title", text: string | undefined): T {
  return text === undefined ? value : { ...value, [name]: text };
}

function questionOf(
  pin: unknown,
  definitions: ReadonlyMap<string, Record<string, unknown>>,
  known: ReadonlyMap<string, string> | undefined,
): OutlineQuestion | undefined {
  if (!isRecord(pin) || typeof pin["questionId"] !== "string") return undefined;
  const questionId = pin["questionId"];
  const definition = definitions.get(questionId);
  if (definition === undefined) {
    return named({ questionId, required: false, proposed: false }, "label", known?.get(questionId));
  }
  const type = definition["type"];
  return named(
    {
      questionId,
      required: definition["required"] === true,
      proposed: true,
      ...(typeof type === "string" && type !== "" ? { type } : {}),
    },
    "label",
    displayText(definition["label"]),
  );
}

function itemOf(
  item: unknown,
  definitions: ReadonlyMap<string, Record<string, unknown>>,
  known: ReadonlyMap<string, string> | undefined,
): OutlineItem | undefined {
  if (isRecord(item) && typeof item["groupId"] === "string" && Array.isArray(item["items"])) {
    const questions = item["items"].flatMap((pin) => {
      const question = questionOf(pin, definitions, known);
      return question === undefined ? [] : [question];
    });
    return named(
      { kind: "group" as const, groupId: item["groupId"], questions },
      "label",
      displayText(item["label"]),
    );
  }
  const question = questionOf(item, definitions, known);
  return question === undefined ? undefined : { kind: "question", ...question };
}

/**
 * The outline of the form a plan creates, or `undefined` when the plan creates no form or carries
 * no draft for it. `known` names library questions the screen already holds.
 */
export function proposedFormOutline(
  proposal: AgentProposal,
  known?: ReadonlyMap<string, string>,
): ProposedFormOutline | undefined {
  if (!proposal.steps.some((step) => step.kind === CREATE_KIND)) return undefined;
  const draft = proposal.steps.find((step) => step.draft !== undefined)?.draft;
  const definition = draft?.definition;
  if (draft === undefined || !isRecord(definition) || !Array.isArray(definition["steps"])) {
    return undefined;
  }
  const definitions = new Map<string, Record<string, unknown>>();
  for (const entry of draft.newQuestions) {
    if (isRecord(entry) && typeof entry["questionId"] === "string") {
      definitions.set(entry["questionId"], entry);
    }
  }
  const steps = definition["steps"].flatMap((raw, index): OutlineStep[] => {
    if (!isRecord(raw)) return [];
    const stepId = typeof raw["stepId"] === "string" ? raw["stepId"] : `step-${String(index)}`;
    const items = (Array.isArray(raw["items"]) ? raw["items"] : []).flatMap((item) => {
      const read = itemOf(item, definitions, known);
      return read === undefined ? [] : [read];
    });
    return [named({ stepId, items }, "title", displayText(raw["title"]))];
  });
  return named(
    { proposalId: proposal.proposalId, steps },
    "title",
    displayText(definition["title"]),
  );
}
