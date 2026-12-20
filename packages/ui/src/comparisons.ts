import { z } from "zod";

import { qcmsPropOf, withQcmsProps } from "./qcms-props.ts";
import type { A2UIStepDocument } from "./A2UIStepRenderer.tsx";
import { INSTANCE_NAME_SEPARATOR } from "./repeat/repeat-node.ts";

/**
 * The ADR-47 comparison prop a compiled control carries, and the refusal it reads at
 * Submit. React-free, so the portal's server path reads it too.
 */

/** The name a comparison travels under on the later side's compiled control. */
export const COMPARISONS_PROP = "comparisons";

export const COMPARISON_OPERATORS = ["equals", "lt", "lte", "gt", "gte"] as const;

export const ComparisonOperatorSchema = z.enum(COMPARISON_OPERATORS);
export type ComparisonOperator = z.infer<typeof ComparisonOperatorSchema>;

export const CompiledComparisonSchema = z
  .object({
    comparisonId: z.string().min(1),
    role: z.enum(["left", "right"]),
    operator: ComparisonOperatorSchema,
    otherLabel: z.string().min(1),
    message: z.string().min(1).optional(),
  })
  .strict();

export type CompiledComparison = z.infer<typeof CompiledComparisonSchema>;

export const ComparisonsSchema = z.array(CompiledComparisonSchema).min(1);

/** The `comparisons` prop of a compiled control node, or `undefined`. */
export function comparisonsOf(props: unknown): readonly CompiledComparison[] | undefined {
  return qcmsPropOf(props, COMPARISONS_PROP, ComparisonsSchema);
}

/** Wraps a vendored control schema so it also accepts the `comparisons` prop. */
export function withComparisons(vendored: z.ZodType): z.ZodType<unknown> {
  return withQcmsProps(vendored, { [COMPARISONS_PROP]: ComparisonsSchema });
}

const INVERSE: Readonly<Record<ComparisonOperator, ComparisonOperator>> = {
  equals: "equals",
  lt: "gt",
  lte: "gte",
  gt: "lt",
  gte: "lte",
};

/**
 * The operator read from the carrying control's own end. `q_end gte q_start` and
 * `q_start lte q_end` are one requirement, so the right side reads the inverse and five
 * default messages cover both sides.
 */
export function readingOperator(entry: CompiledComparison): ComparisonOperator {
  return entry.role === "left" ? entry.operator : INVERSE[entry.operator];
}

/** One comparison the sweep refused, as the API named it (ADR-47). */
export interface ComparisonFailure {
  readonly comparisonId: string;
  /** The instance it failed in, for a comparison between two members of a group. */
  readonly instanceId?: string;
}

interface MutableNode {
  type: string;
  props?: Record<string, unknown>;
  children?: MutableNode | MutableNode[] | string;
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

/** Whether a rendered field name belongs to the instance the refusal named. */
function inInstance(field: string, instanceId: string | undefined): boolean {
  const separator = field.lastIndexOf(INSTANCE_NAME_SEPARATOR);
  if (instanceId === undefined) return separator < 0;
  return field.slice(0, separator) === instanceId;
}

/**
 * A message per refused field, read off the rendered document: the control carrying the
 * comparison is the one the respondent is sent to, and it carries the other question's
 * label, so nothing here needs the form definition. The author's message wins over the
 * app's default, as it does for every other refusal (ADR-32).
 */
export function comparisonFieldErrors(
  document: A2UIStepDocument | null,
  failures: readonly ComparisonFailure[],
  defaultMessage: (operator: ComparisonOperator, otherLabel: string) => string,
): Readonly<Record<string, string>> {
  if (document === null || failures.length === 0) return {};
  const refused = new Map(failures.map((failure) => [failure.comparisonId, failure]));
  const resolved: Record<string, string> = {};
  forEachNode(document.root, (node) => {
    const field = node.props?.name;
    if (typeof field !== "string" || Object.hasOwn(resolved, field)) return;
    for (const entry of comparisonsOf(node.props) ?? []) {
      const failure = refused.get(entry.comparisonId);
      if (failure === undefined || !inInstance(field, failure.instanceId)) continue;
      resolved[field] = entry.message ?? defaultMessage(readingOperator(entry), entry.otherLabel);
      return;
    }
  });
  return resolved;
}
