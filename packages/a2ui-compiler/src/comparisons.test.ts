import {
  compileDraft,
  parseFormDefinition,
  parseQuestionVersionRecord,
  type FrozenSnapshot,
  type QuestionId,
  type QuestionVersionRecord,
} from "@roonga/qcms-core";
import { describe, expect, it } from "vitest";

import { compileForm } from "./compile.js";
import { compiledComparisons } from "./comparisons.js";
import type { A2UINode } from "./types.js";

// The golden corpus owns the byte-level contract; this file owns where the prop
// lands and what it says (ADR-47).

const en = (value: string): { en: string } => ({ en: value });

function dateQuestion(questionId: string, label: string): Record<string, unknown> {
  return { type: "date", questionId, label: en(label) };
}

function textQuestion(questionId: string, label: string): Record<string, unknown> {
  return { type: "shortText", questionId, label: en(label) };
}

function snapshotOf(
  questions: readonly Record<string, unknown>[],
  comparisons: readonly Record<string, unknown>[],
  group?: Record<string, unknown>,
): FrozenSnapshot {
  const records: QuestionVersionRecord[] = questions.map((definition) => {
    const parsed = parseQuestionVersionRecord({
      questionId: definition.questionId,
      version: 1,
      definition,
    });
    if (!parsed.ok) {
      throw new Error(`question did not parse: ${JSON.stringify(parsed.error)}`);
    }
    return parsed.value;
  });
  const items =
    group === undefined
      ? records.map((record) => ({ questionId: record.questionId, version: 1 }))
      : [
          {
            ...group,
            items: records.map((record) => ({ questionId: record.questionId, version: 1 })),
          },
        ];
  const form = parseFormDefinition({
    formId: "frm_cmp_unit",
    defaultLocale: "en",
    title: en("Comparisons"),
    steps: [{ stepId: "stp_only", title: en("Only step"), items }],
    rules: [],
    ...(comparisons.length === 0 ? {} : { comparisons }),
  });
  if (!form.ok) throw new Error(`form did not parse: ${JSON.stringify(form.error)}`);
  const published = new Map<QuestionId, Set<number>>(
    records.map((record) => [record.questionId, new Set([1])]),
  );
  const result = compileDraft({
    definition: form.value,
    resolveQuestion: (questionId, version) =>
      records.find((record) => record.questionId === questionId && version === 1),
    publishedQuestionVersions: published,
  });
  if (!result.ok) throw new Error(`draft did not publish: ${JSON.stringify(result.error)}`);
  return result.value.snapshot;
}

function controls(snapshot: FrozenSnapshot): Map<string, A2UINode> {
  const root = compileForm(snapshot, {}).documents[0]?.root;
  if (root === undefined) throw new Error("no compiled document");
  const byName = new Map<string, A2UINode>();
  const walk = (node: A2UINode): void => {
    const name = node.props?.name;
    if (typeof name === "string") byName.set(name, node);
    const { children } = node;
    if (children !== undefined && typeof children !== "string") {
      for (const child of children) walk(child);
    }
  };
  walk(root);
  return byName;
}

const DATES = [dateQuestion("q_start", "Start date"), dateQuestion("q_end", "End date")];

describe("the comparison wrapper prop", () => {
  it("lands on the later side's control alone, so one control owns the check", () => {
    const compiled = controls(
      snapshotOf(DATES, [
        {
          comparisonId: "cmp_end_after_start",
          left: "q_end",
          operator: "gte",
          right: "q_start",
          message: en("The end date must be on or after the start date."),
        },
      ]),
    );
    expect(compiled.get("q_start")?.props).not.toHaveProperty("comparisons");
    expect(compiled.get("q_end")?.props?.comparisons).toEqual([
      {
        comparisonId: "cmp_end_after_start",
        role: "left",
        operator: "gte",
        otherLabel: "Start date",
        message: "The end date must be on or after the start date.",
      },
    ]);
  });

  it("marks the carrying control's role, so a default message reads from its own end", () => {
    const compiled = controls(
      snapshotOf(DATES, [
        { comparisonId: "cmp_start_before_end", left: "q_start", operator: "lte", right: "q_end" },
      ]),
    );
    expect(compiled.get("q_end")?.props?.comparisons).toEqual([
      {
        comparisonId: "cmp_start_before_end",
        role: "right",
        operator: "lte",
        otherLabel: "Start date",
      },
    ]);
  });

  it("omits the message where the author wrote none, leaving the catalog default to it", () => {
    const compiled = controls(
      snapshotOf(
        [textQuestion("q_email", "Email address"), textQuestion("q_email_again", "Confirm email")],
        [
          {
            comparisonId: "cmp_email_confirmed",
            left: "q_email",
            operator: "equals",
            right: "q_email_again",
          },
        ],
      ),
    );
    const carried = compiled.get("q_email_again")?.props?.comparisons;
    expect(carried).toEqual([
      {
        comparisonId: "cmp_email_confirmed",
        role: "right",
        operator: "equals",
        otherLabel: "Email address",
      },
    ]);
  });

  it("carries every comparison one control is the later side of, in definition order", () => {
    const compiled = controls(
      snapshotOf(
        [
          dateQuestion("q_first", "First date"),
          dateQuestion("q_second", "Second date"),
          dateQuestion("q_third", "Third date"),
        ],
        [
          {
            comparisonId: "cmp_third_after_first",
            left: "q_third",
            operator: "gt",
            right: "q_first",
          },
          {
            comparisonId: "cmp_third_after_second",
            left: "q_third",
            operator: "gt",
            right: "q_second",
          },
        ],
      ),
    );
    expect(compiled.get("q_third")?.props?.comparisons).toEqual([
      {
        comparisonId: "cmp_third_after_first",
        role: "left",
        operator: "gt",
        otherLabel: "First date",
      },
      {
        comparisonId: "cmp_third_after_second",
        role: "left",
        operator: "gt",
        otherLabel: "Second date",
      },
    ]);
  });

  it("reaches a member of a repeating group, where the check runs per instance", () => {
    const compiled = controls(
      snapshotOf(
        DATES,
        [{ comparisonId: "cmp_end_after_start", left: "q_end", operator: "gte", right: "q_start" }],
        {
          groupId: "grp_trips",
          label: en("Trips"),
          instanceLabel: en("Trip {n}"),
          count: { source: "open", min: 0, max: 3 },
          presentation: "stacked",
        },
      ),
    );
    expect(compiled.get("q_end")?.props?.comparisons).toEqual([
      {
        comparisonId: "cmp_end_after_start",
        role: "left",
        operator: "gte",
        otherLabel: "Start date",
      },
    ]);
  });

  it("emits nothing for a form that declares none, so earlier content is unchanged", () => {
    const snapshot = snapshotOf(DATES, []);
    const resolveNothing = (): string => {
      throw new Error("a form with no comparison resolves no comparison text");
    };
    expect(compiledComparisons(snapshot, resolveNothing).size).toBe(0);
    for (const control of controls(snapshot).values()) {
      expect(control.props).not.toHaveProperty("comparisons");
    }
  });
});
