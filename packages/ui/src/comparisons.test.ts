import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  COMPARISON_OPERATORS,
  COMPARISONS_PROP,
  comparisonFieldErrors,
  comparisonsOf,
  ComparisonsSchema,
  readingOperator,
  type ComparisonOperator,
  type CompiledComparison,
} from "./comparisons.ts";
import { withQcmsProps } from "./qcms-props.ts";
import type { A2UIStepDocument } from "./A2UIStepRenderer.tsx";

// The compiler owns which control carries a comparison; this file owns what the
// renderer makes of it (ADR-47).

const VendoredSchema = z.strictObject({
  type: z.literal("DatePicker"),
  props: z.strictObject({ name: z.string(), label: z.string() }).optional(),
});

// The registry's own wrapping, so the schema is tested as the renderer admits it.
const wrapped = withQcmsProps(VendoredSchema, { [COMPARISONS_PROP]: ComparisonsSchema });

const entry = (over: Partial<CompiledComparison> = {}): CompiledComparison => ({
  comparisonId: "cmp_end_after_start",
  role: "left",
  operator: "gte",
  otherLabel: "Start date",
  ...over,
});

const node = (props: Record<string, unknown>): unknown => ({ type: "DatePicker", props });

const defaultMessage = (operator: ComparisonOperator, otherLabel: string): string =>
  `${operator}:${otherLabel}`;

function documentOf(controls: readonly Record<string, unknown>[]): A2UIStepDocument {
  return {
    stepId: "stp_only",
    root: {
      type: "Form",
      children: controls.map((props) => ({ type: "DatePicker", props })),
    },
  };
}

describe("the comparisons prop", () => {
  it("accepts a control carrying it beside the vendored props", () => {
    const result = wrapped.safeParse(
      node({ name: "q_end", label: "End date", comparisons: [entry({ message: "Fix it." })] }),
    );
    expect(result.success).toBe(true);
  });

  it("refuses a malformed entry rather than ignoring it", () => {
    expect(wrapped.safeParse(node({ name: "q_end", label: "End", comparisons: [] })).success).toBe(
      false,
    );
    expect(
      wrapped.safeParse(node({ name: "q_end", label: "End", comparisons: [{ role: "left" }] }))
        .success,
    ).toBe(false);
  });

  it("still refuses a prop no wrapper admits", () => {
    expect(wrapped.safeParse(node({ name: "q_end", label: "End", invented: true })).success).toBe(
      false,
    );
  });

  it("reads the prop off a control, and nothing off one without it", () => {
    expect(comparisonsOf({ name: "q_end", comparisons: [entry()] })).toEqual([entry()]);
    expect(comparisonsOf({ name: "q_start" })).toBeUndefined();
  });
});

describe("readingOperator", () => {
  it("leaves the left side's operator as the author wrote it", () => {
    for (const operator of COMPARISON_OPERATORS) {
      expect(readingOperator(entry({ role: "left", operator }))).toBe(operator);
    }
  });

  it("inverts it for the right side, so one requirement reads alike from both ends", () => {
    const inverted = COMPARISON_OPERATORS.map((operator) =>
      readingOperator(entry({ role: "right", operator })),
    );
    expect(inverted).toEqual(["equals", "gt", "gte", "lt", "lte"]);
  });
});

describe("comparisonFieldErrors", () => {
  it("names the control carrying the refused comparison, and no other", () => {
    const document = documentOf([
      { name: "q_start", label: "Start date" },
      { name: "q_end", label: "End date", comparisons: [entry()] },
    ]);
    expect(
      comparisonFieldErrors(document, [{ comparisonId: "cmp_end_after_start" }], defaultMessage),
    ).toEqual({ q_end: "gte:Start date" });
  });

  it("prefers the author's message to the app's default (ADR-32)", () => {
    const document = documentOf([
      { name: "q_end", label: "End date", comparisons: [entry({ message: "Check the dates." })] },
    ]);
    expect(
      comparisonFieldErrors(document, [{ comparisonId: "cmp_end_after_start" }], defaultMessage),
    ).toEqual({ q_end: "Check the dates." });
  });

  it("names only the instance the refusal failed in", () => {
    const document = documentOf([
      { name: "ins_one/q_end", label: "End date", comparisons: [entry()] },
      { name: "ins_two/q_end", label: "End date", comparisons: [entry()] },
    ]);
    expect(
      comparisonFieldErrors(
        document,
        [{ comparisonId: "cmp_end_after_start", instanceId: "ins_two" }],
        defaultMessage,
      ),
    ).toEqual({ "ins_two/q_end": "gte:Start date" });
  });

  it("leaves a group's fields alone for a refusal that named no instance", () => {
    const document = documentOf([
      { name: "ins_one/q_end", label: "End date", comparisons: [entry()] },
    ]);
    expect(
      comparisonFieldErrors(document, [{ comparisonId: "cmp_end_after_start" }], defaultMessage),
    ).toEqual({});
  });

  it("reports one message per field, the first comparison it carries that failed", () => {
    const document = documentOf([
      {
        name: "q_spend",
        label: "Planned spend",
        comparisons: [
          entry({ comparisonId: "cmp_within_budget", operator: "lte", otherLabel: "Budget" }),
          entry({ comparisonId: "cmp_covers_committed", otherLabel: "Committed" }),
        ],
      },
    ]);
    expect(
      comparisonFieldErrors(
        document,
        [{ comparisonId: "cmp_within_budget" }, { comparisonId: "cmp_covers_committed" }],
        defaultMessage,
      ),
    ).toEqual({ q_spend: "lte:Budget" });
  });

  it("reports the one that failed where a control carries two and one holds", () => {
    const document = documentOf([
      {
        name: "q_spend",
        label: "Planned spend",
        comparisons: [
          entry({ comparisonId: "cmp_within_budget", operator: "lte", otherLabel: "Budget" }),
          entry({ comparisonId: "cmp_covers_committed", otherLabel: "Committed" }),
        ],
      },
    ]);
    expect(
      comparisonFieldErrors(document, [{ comparisonId: "cmp_covers_committed" }], defaultMessage),
    ).toEqual({ q_spend: "gte:Committed" });
  });

  it("says nothing for an absent document, an empty list or a comparison off this step", () => {
    const document = documentOf([{ name: "q_end", label: "End date", comparisons: [entry()] }]);
    expect(
      comparisonFieldErrors(null, [{ comparisonId: "cmp_end_after_start" }], defaultMessage),
    ).toEqual({});
    expect(comparisonFieldErrors(document, [], defaultMessage)).toEqual({});
    expect(
      comparisonFieldErrors(document, [{ comparisonId: "cmp_elsewhere" }], defaultMessage),
    ).toEqual({});
  });
});
