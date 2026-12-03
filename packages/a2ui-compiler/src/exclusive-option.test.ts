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
import type { A2UINode } from "./types.js";

// The golden corpus owns the byte-level contract; this file owns the shape of the
// marker's forwarding (ADR-46).

const en = (value: string): { en: string } => ({ en: value });

function snapshotOf(definition: Record<string, unknown>): FrozenSnapshot {
  const parsedQuestion = parseQuestionVersionRecord({
    questionId: definition.questionId,
    version: 1,
    definition,
  });
  if (!parsedQuestion.ok) {
    throw new Error(`question did not parse: ${JSON.stringify(parsedQuestion.error)}`);
  }
  const record: QuestionVersionRecord = parsedQuestion.value;
  const form = parseFormDefinition({
    formId: "frm_exclusive",
    defaultLocale: "en",
    title: en("Exclusive"),
    steps: [
      {
        stepId: "stp_only",
        title: en("Only step"),
        items: [{ questionId: record.questionId, version: 1 }],
      },
    ],
    rules: [],
  });
  if (!form.ok) throw new Error(`form did not parse: ${JSON.stringify(form.error)}`);
  const published = new Map<QuestionId, Set<number>>([[record.questionId, new Set([1])]]);
  const result = compileDraft({
    definition: form.value,
    resolveQuestion: (questionId, version) =>
      questionId === record.questionId && version === 1 ? record : undefined,
    publishedQuestionVersions: published,
  });
  if (!result.ok) throw new Error(`draft did not publish: ${JSON.stringify(result.error)}`);
  return result.value.snapshot;
}

function groupFor(definition: Record<string, unknown>): A2UINode {
  const root = compileForm(snapshotOf(definition), {}).documents[0]?.root;
  if (root === undefined) throw new Error("no compiled document");
  const nodes: A2UINode[] = [];
  const walk = (node: A2UINode): void => {
    nodes.push(node);
    const { children } = node;
    if (children === undefined || typeof children === "string") return;
    for (const child of children) walk(child);
  };
  walk(root);
  const group = nodes.find((node) => node.type === "CheckboxGroup");
  if (group === undefined) throw new Error("no CheckboxGroup");
  return group;
}

const COVER = {
  type: "multiChoice",
  questionId: "q_cover",
  label: en("Which cover?"),
  options: [
    { optionId: "opt_breakdown", label: en("Breakdown") },
    { optionId: "opt_windscreen", label: en("Windscreen") },
  ],
};

describe("the standalone option's compiled marker (ADR-46)", () => {
  it("names the option in one QCMS wrapper prop on the group", () => {
    const group = groupFor({
      ...COVER,
      options: [
        ...COVER.options,
        { optionId: "opt_none", label: en("None of these"), exclusive: true },
      ],
    });
    expect(group.props?.exclusive).toEqual({ optionId: "opt_none" });
  });

  it("leaves the children untouched, the vendored Checkbox schema being strict", () => {
    const group = groupFor({
      ...COVER,
      options: [
        ...COVER.options,
        { optionId: "opt_none", label: en("None of these"), exclusive: true },
      ],
    });
    const children: readonly A2UINode[] =
      group.children === undefined || typeof group.children === "string" ? [] : group.children;
    expect(children.map((child) => child.props)).toEqual([
      { value: "opt_breakdown", label: "Breakdown" },
      { value: "opt_windscreen", label: "Windscreen" },
      { value: "opt_none", label: "None of these" },
    ]);
  });

  it("omits the prop where no option stands alone", () => {
    expect(groupFor(COVER).props).not.toHaveProperty("exclusive");
  });
});
