import { isQuestionId, isRuleId, isStepId } from "@roonga/qcms-core";

import { canonicalJson } from "./proposal-token.js";

/** The element kinds a draft change can touch, as the publish comparison names them. */
export type TouchedKind = "title" | "step" | "question" | "rule";

export interface TouchedElement {
  readonly kind: TouchedKind;
  readonly id: string;
}

const TITLE = "title";

function keyed(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function entries(value: unknown): readonly Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown): Record<string, unknown>[] => {
    const entry = keyed(item);
    return entry === undefined ? [] : [entry];
  });
}

function byId(
  items: readonly Record<string, unknown>[],
  key: string,
): ReadonlyMap<string, unknown> {
  const map = new Map<string, unknown>();
  for (const item of items) {
    const id = item[key];
    if (typeof id === "string" && !map.has(id)) map.set(id, item);
  }
  return map;
}

function pins(definition: Record<string, unknown> | undefined): ReadonlyMap<string, unknown> {
  const map = new Map<string, unknown>();
  for (const step of entries(definition?.["steps"])) {
    for (const item of entries(step["items"])) {
      const members = typeof item["groupId"] === "string" ? entries(item["items"]) : [item];
      for (const pin of members) {
        const id = pin["questionId"];
        if (typeof id === "string" && !map.has(id)) map.set(id, pin["version"]);
      }
    }
  }
  return map;
}

function moved(before: ReadonlyMap<string, unknown>, after: ReadonlyMap<string, unknown>) {
  const ids = new Set([...before.keys(), ...after.keys()]);
  return [...ids].filter(
    (id) => canonicalJson(before.get(id) ?? null) !== canonicalJson(after.get(id) ?? null),
  );
}

/**
 * The elements whose content differs between two draft definitions, by the publish
 * comparison's own grain. Only ids that parse as ids are kept, so nothing authored can reach
 * the audit row through a malformed definition.
 */
export function touchedElements(before: unknown, after: unknown): readonly string[] {
  const from = keyed(before);
  const to = keyed(after);
  const touched: string[] = [];
  if (canonicalJson(from?.["title"] ?? null) !== canonicalJson(to?.["title"] ?? null)) {
    touched.push(TITLE);
  }
  const steps = moved(
    byId(entries(from?.["steps"]), "stepId"),
    byId(entries(to?.["steps"]), "stepId"),
  );
  touched.push(...steps.filter((id) => isStepId(id)).map((id) => `step:${id}`));
  touched.push(
    ...moved(pins(from), pins(to))
      .filter((id) => isQuestionId(id))
      .map((id) => `question:${id}`),
  );
  const rules = moved(
    byId(entries(from?.["rules"]), "ruleId"),
    byId(entries(to?.["rules"]), "ruleId"),
  );
  touched.push(...rules.filter((id) => isRuleId(id)).map((id) => `rule:${id}`));
  return touched;
}

/** The stored strings read back as elements; anything not in the stored shape is dropped. */
export function readTouchedElements(stored: readonly string[] | null): TouchedElement[] | null {
  if (stored === null) return null;
  return stored.flatMap((entry): TouchedElement[] => {
    if (entry === TITLE) return [{ kind: "title", id: TITLE }];
    const at = entry.indexOf(":");
    const kind = entry.slice(0, at);
    const id = entry.slice(at + 1);
    if (at <= 0 || id === "") return [];
    if (kind === "step" || kind === "question" || kind === "rule") return [{ kind, id }];
    return [];
  });
}
