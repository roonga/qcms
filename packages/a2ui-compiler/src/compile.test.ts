import { fileURLToPath } from "node:url";

import {
  compileDraft,
  parseFormDefinition,
  parseLocaleCode,
  parseQuestionDefinition,
  parseQuestionVersionRecord,
  type FrozenSnapshot,
  type LocaleCode,
  type QuestionDefinition,
  type QuestionId,
  type QuestionVersionRecord,
} from "@roonga/qcms-core";
import { parseNode } from "@a2ra/core";
import { describe, expect, it, vi } from "vitest";

import { compileForm, compileFormWith } from "./compile.js";
import { questionToNode, type TextResolver } from "./mapping.js";
import type { StepResolver } from "./step-resolver.js";
import type { A2UINode } from "./types.js";

// Built through the real publish path, so the compiler receives a genuine
// deep-frozen snapshot.
function buildKitchenSinkSnapshot(): FrozenSnapshot {
  const en = (value: string): { en: string } => ({ en: value });

  const rawQuestions = [
    {
      questionId: "q_full_name",
      version: 1,
      definition: {
        type: "shortText",
        questionId: "q_full_name",
        label: en("Full name"),
        help: en("As it appears on your ID."),
        required: true,
        constraints: { minLength: 2, maxLength: 100, pattern: "^[a-zA-Z ]+$" },
      },
    },
    {
      questionId: "q_bio",
      version: 1,
      definition: {
        type: "longText",
        questionId: "q_bio",
        label: en("Short bio"),
        required: false,
        constraints: { maxLength: 500 },
      },
    },
    {
      questionId: "q_age",
      version: 1,
      definition: {
        type: "number",
        questionId: "q_age",
        label: en("Age"),
        help: en("In whole years."),
        required: true,
        constraints: { min: 0, max: 120, integer: true },
      },
    },
    {
      questionId: "q_dob",
      version: 1,
      definition: {
        type: "date",
        questionId: "q_dob",
        label: en("Date of birth"),
        required: false,
        constraints: { min: "1900-01-01", max: "2025-12-31" },
      },
    },
    {
      questionId: "q_at_fault_accident",
      version: 1,
      definition: {
        type: "boolean",
        questionId: "q_at_fault_accident",
        label: en("Any at-fault accident in the last 3 years?"),
        required: true,
      },
    },
    {
      questionId: "q_coverage",
      version: 1,
      definition: {
        type: "singleChoice",
        questionId: "q_coverage",
        label: en("Coverage level"),
        required: true,
        options: [
          { optionId: "opt_basic", label: en("Basic") },
          { optionId: "opt_standard", label: en("Standard") },
          { optionId: "opt_premium", label: en("Premium") },
        ],
      },
    },
    {
      questionId: "q_country",
      version: 1,
      definition: {
        type: "singleChoice",
        questionId: "q_country",
        label: en("Country of residence"),
        help: en("Where you currently live."),
        required: false,
        options: [
          { optionId: "opt_us", label: en("United States") },
          { optionId: "opt_ca", label: en("Canada") },
          { optionId: "opt_gb", label: en("United Kingdom") },
          { optionId: "opt_au", label: en("Australia") },
          { optionId: "opt_de", label: en("Germany") },
          { optionId: "opt_fr", label: en("France") },
          { optionId: "opt_jp", label: en("Japan") },
          { optionId: "opt_in", label: en("India") },
        ],
      },
    },
    {
      questionId: "q_conditions",
      version: 1,
      definition: {
        type: "multiChoice",
        questionId: "q_conditions",
        label: en("Pre-existing conditions"),
        help: en("Select all that apply."),
        required: false,
        options: [
          { optionId: "opt_diabetes", label: en("Diabetes") },
          { optionId: "opt_hypertension", label: en("Hypertension") },
          { optionId: "opt_asthma", label: en("Asthma") },
        ],
        constraints: { minSelected: 0, maxSelected: 2 },
      },
    },
  ];

  const records: QuestionVersionRecord[] = rawQuestions.map((raw) => {
    const parsed = parseQuestionVersionRecord(raw);
    if (!parsed.ok) {
      throw new Error(`fixture question invalid: ${JSON.stringify(parsed.error)}`);
    }
    return parsed.value;
  });

  const rawForm = {
    formId: "frm_kitchen_sink",
    defaultLocale: "en",
    title: en("Kitchen-sink questionnaire"),
    steps: [
      {
        stepId: "stp_about",
        title: en("About you"),
        items: [
          { questionId: "q_full_name", version: 1 },
          { questionId: "q_bio", version: 1 },
          { questionId: "q_age", version: 1 },
          { questionId: "q_dob", version: 1 },
        ],
      },
      {
        stepId: "stp_history",
        title: en("Health details"),
        items: [
          { questionId: "q_at_fault_accident", version: 1 },
          { questionId: "q_coverage", version: 1 },
          { questionId: "q_country", version: 1 },
          { questionId: "q_conditions", version: 1 },
        ],
      },
    ],
    rules: [],
  };

  const form = parseFormDefinition(rawForm);
  if (!form.ok) {
    throw new Error(`fixture form invalid: ${JSON.stringify(form.error)}`);
  }

  const byPin = new Map(records.map((r) => [`${r.questionId} ${String(r.version)}`, r]));
  const publishedQuestionVersions = new Map<QuestionId, ReadonlySet<number>>(
    records.map((r) => [r.questionId, new Set([r.version])]),
  );

  const result = compileDraft({
    definition: form.value,
    resolveQuestion: (questionId, version) => byPin.get(`${questionId} ${String(version)}`),
    publishedQuestionVersions,
  });
  if (!result.ok) {
    throw new Error(`fixture snapshot did not publish: ${JSON.stringify(result.error)}`);
  }
  return result.value.snapshot;
}

function childNodes(node: A2UINode): readonly A2UINode[] {
  const children = node.children;
  return children !== undefined && typeof children !== "string" ? children : [];
}

function collectTypes(node: A2UINode, into: Set<string> = new Set()): Set<string> {
  into.add(node.type);
  for (const child of childNodes(node)) {
    collectTypes(child, into);
  }
  return into;
}

function walk(node: A2UINode, into: A2UINode[] = []): A2UINode[] {
  into.push(node);
  for (const child of childNodes(node)) {
    walk(child, into);
  }
  return into;
}

// Validates against the vendored strict parser (ADR-22). Its declarations use `.ts`
// import extensions, so symbols resolve to `error` under type-aware lint.
function assertValidA2uiNode(node: A2UINode): void {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- upstream d.ts type-resolution defect (see above)
  parseNode(node);
}

function localeOf(value: string): LocaleCode {
  const parsed = parseLocaleCode(value);
  if (!parsed.ok) {
    throw new Error(`invalid test locale: ${value}`);
  }
  return parsed.value;
}

const snapshot = buildKitchenSinkSnapshot();

describe("compileForm (kitchen-sink)", () => {
  it("produces one document per step, keyed by stepId in form order", () => {
    const compiled = compileForm(snapshot, {});
    expect(compiled.documents.map((d) => d.stepId)).toEqual(["stp_about", "stp_history"]);
  });

  it("stamps the compiler and A2UI-spec versions (ADR-18)", () => {
    const compiled = compileForm(snapshot, {});
    expect(compiled.compilerVersion).toBe("0.5.0");
    expect(compiled.a2uiSpecVersion).toBe("1.0.0-preview.7");
  });

  it("emits every question type's component across the documents (exit criterion 1)", () => {
    const compiled = compileForm(snapshot, {});
    const types = new Set<string>();
    for (const doc of compiled.documents) {
      collectTypes(doc.root, types);
    }
    for (const expected of [
      "Form",
      "Flex",
      "Text",
      "TextField",
      "TextArea",
      "NumberField",
      "DatePicker",
      "RadioGroup",
      "Radio",
      "Select",
      "CheckboxGroup",
      "Checkbox",
    ]) {
      expect(types).toContain(expected);
    }
  });

  it("maps each control to the component and props the mapping doc specifies", () => {
    const [about, health] = compileForm(snapshot, {}).documents;
    const nodes = [...walk(about!.root), ...walk(health!.root)];
    const byName = (name: string) =>
      nodes.find((n) => (n.props as { name?: string } | undefined)?.name === name);

    expect(byName("q_full_name")).toMatchObject({
      type: "TextField",
      props: { label: "Full name", description: "As it appears on your ID.", isRequired: true },
    });
    expect(byName("q_bio")).toMatchObject({ type: "TextArea", props: { maxLength: 500 } });
    expect(byName("q_age")).toMatchObject({
      type: "NumberField",
      props: { minValue: 0, maxValue: 120, step: 1, isRequired: true },
    });
    expect(byName("q_dob")).toMatchObject({
      type: "DatePicker",
      props: { granularity: "day", minValue: "1900-01-01", maxValue: "2025-12-31" },
    });
    expect(byName("q_at_fault_accident")).toMatchObject({ type: "RadioGroup" });
    expect(byName("q_coverage")).toMatchObject({ type: "RadioGroup" });
    expect(byName("q_country")).toMatchObject({ type: "Select" });
    expect(byName("q_conditions")).toMatchObject({
      type: "CheckboxGroup",
      props: { orientation: "vertical" },
    });
  });

  it("renders boolean as a two-child yes/no RadioGroup with true/false values", () => {
    const health = compileForm(snapshot, {}).documents[1]!;
    const group = walk(health.root).find(
      (n) => (n.props as { name?: string } | undefined)?.name === "q_at_fault_accident",
    )!;
    expect(group.children).toEqual([
      { type: "Radio", props: { value: "true", label: "Yes" } },
      { type: "Radio", props: { value: "false", label: "No" } },
    ]);
  });

  it("carries option ids as radio/checkbox/select values", () => {
    const health = compileForm(snapshot, {}).documents[1]!;
    const coverage = walk(health.root).find(
      (n) => (n.props as { name?: string } | undefined)?.name === "q_coverage",
    )!;
    expect(childNodes(coverage).map((c) => c.props?.value)).toEqual([
      "opt_basic",
      "opt_standard",
      "opt_premium",
    ]);
    const country = walk(health.root).find(
      (n) => (n.props as { name?: string } | undefined)?.name === "q_country",
    )!;
    expect((country.props as { items: { value: string }[] }).items.map((i) => i.value)).toEqual([
      "opt_us",
      "opt_ca",
      "opt_gb",
      "opt_au",
      "opt_de",
      "opt_fr",
      "opt_jp",
      "opt_in",
    ]);
  });

  it("leaves every control's error slot (errorMessage) unset for the renderer (028)", () => {
    const compiled = compileForm(snapshot, {});
    for (const doc of compiled.documents) {
      for (const node of walk(doc.root)) {
        expect(
          (node.props as { errorMessage?: unknown } | undefined)?.errorMessage,
        ).toBeUndefined();
      }
    }
  });

  it("emits the step title as h2 on every step and no form title anywhere", () => {
    const [about, health] = compileForm(snapshot, {}).documents;
    const headings = (doc: typeof about) =>
      walk(doc!.root)
        .filter((n) => n.type === "Text")
        .map((n) => ({ as: (n.props as { as?: string }).as, text: n.children }));
    expect(headings(about)).toEqual([{ as: "h2", text: "About you" }]);
    expect(headings(health)).toEqual([{ as: "h2", text: "Health details" }]);
  });

  it("leaves the respondent page one h1 to spend: the document carries none", () => {
    const compiled = compileForm(snapshot, {});
    const levels = compiled.documents
      .flatMap((doc) => walk(doc.root))
      .filter((node) => node.type === "Text")
      .map((node) => (node.props as { as?: string }).as);
    expect(levels).not.toContain("h1");
    expect(levels).toContain("h2");
    expect(
      JSON.stringify(compiled.documents).includes(snapshot.definition.title["en" as never] ?? ""),
    ).toBe(false);
  });

  it("is deterministic: two runs are deep-equal (exit criterion 2)", () => {
    expect(compileForm(snapshot, {})).toEqual(compileForm(snapshot, {}));
  });

  it("resolves through the default locale when options.locale has no explicit entry (R7)", () => {
    const withLocale = compileForm(snapshot, { locale: localeOf("fr") });
    expect(withLocale.documents).toEqual(compileForm(snapshot, {}).documents);
  });

  it("validates every compiled document against the pinned @a2ra/core schemas (exit criterion 5)", () => {
    const compiled = compileForm(snapshot, {});
    for (const doc of compiled.documents) {
      expect(() => {
        assertValidA2uiNode(doc.root);
      }).not.toThrow();
    }
  });

  it("matches the committed golden output (hand-reviewed; seeds task 012)", async () => {
    const compiled = compileForm(snapshot, {});
    await expect(`${JSON.stringify(compiled, null, 2)}\n`).toMatchFileSnapshot(
      fileURLToPath(new URL("../fixtures/kitchen-sink.a2ui.json", import.meta.url)),
    );
  });
});

describe("questionToNode (longText length bounds)", () => {
  const EN = localeOf("en");
  const resolve: TextResolver = (text) => text[EN] ?? "";

  function longText(constraints: Record<string, number>): QuestionDefinition {
    const parsed = parseQuestionDefinition({
      type: "longText",
      questionId: "q_what_happened",
      label: { en: "What happened?" },
      constraints,
    });
    if (!parsed.ok) {
      throw new Error(`definition did not parse: ${JSON.stringify(parsed.error)}`);
    }
    return parsed.value;
  }

  it("forwards a minimum beside the maximum, as the mapping doc specifies", () => {
    expect(questionToNode(longText({ minLength: 40, maxLength: 1000 }), resolve, EN)).toEqual({
      type: "TextArea",
      props: { label: "What happened?", name: "q_what_happened", minLength: 40, maxLength: 1000 },
    });
  });

  it("omits the bound the author left unset rather than emitting a default", () => {
    expect(questionToNode(longText({ minLength: 25 }), resolve, EN).props).toEqual({
      label: "What happened?",
      name: "q_what_happened",
      minLength: 25,
    });
  });
});

describe("questionToNode (a number's decimal scale)", () => {
  const EN = localeOf("en");
  const resolve: TextResolver = (text) => text[EN] ?? "";

  function number(constraints: Record<string, number | boolean>): QuestionDefinition {
    const parsed = parseQuestionDefinition({
      type: "number",
      questionId: "q_amount",
      label: { en: "Amount" },
      constraints,
    });
    if (!parsed.ok) {
      throw new Error(`definition did not parse: ${JSON.stringify(parsed.error)}`);
    }
    return parsed.value;
  }

  it.each([
    { decimalPlaces: 1, step: 0.1 },
    { decimalPlaces: 2, step: 0.01 },
    { decimalPlaces: 6, step: 0.000001 },
  ])("compiles a scale of $decimalPlaces to step $step", ({ decimalPlaces, step }) => {
    expect(questionToNode(number({ decimalPlaces }), resolve, EN).props).toEqual({
      label: "Amount",
      name: "q_amount",
      step,
    });
  });

  it("leaves a whole-number question on step one and an unscaled one with no step", () => {
    expect(questionToNode(number({ integer: true }), resolve, EN).props).toMatchObject({ step: 1 });
    expect(questionToNode(number({ min: 0 }), resolve, EN).props).toEqual({
      label: "Amount",
      name: "q_amount",
      minValue: 0,
    });
  });

  it("compiles no format: `step` is the whole of what the document says about the scale", () => {
    const props = questionToNode(number({ decimalPlaces: 2 }), resolve, EN).props ?? {};
    expect(Object.keys(props)).not.toContain("formatOptions");
  });
});

describe("questionToNode (date bounds relative to today, ADR-45)", () => {
  const EN = localeOf("en");
  const resolve: TextResolver = (text) => text[EN] ?? "";

  function dateQuestion(constraints: Record<string, unknown>): QuestionDefinition {
    const parsed = parseQuestionDefinition({
      type: "date",
      questionId: "q_travel_date",
      label: { en: "Travel date" },
      constraints,
    });
    if (!parsed.ok) {
      throw new Error(`definition did not parse: ${JSON.stringify(parsed.error)}`);
    }
    return parsed.value;
  }

  it("stores a relative bound unresolved, in a QCMS wrapper prop", () => {
    const node = questionToNode(
      dateQuestion({
        min: { relativeTo: "today" },
        max: { relativeTo: "today", offset: { unit: "days", amount: 90 } },
      }),
      resolve,
      EN,
    );
    expect(node.props).toEqual({
      label: "Travel date",
      name: "q_travel_date",
      granularity: "day",
      dateBounds: {
        min: { relativeTo: "today" },
        max: { relativeTo: "today", offset: { unit: "days", amount: 90 } },
      },
    });
  });

  it("leaves a literal bound on the vendored prop, and carries a mixed pair in both", () => {
    const node = questionToNode(
      dateQuestion({ min: "2000-01-01", max: { relativeTo: "today" } }),
      resolve,
      EN,
    );
    expect(node.props).toEqual({
      label: "Travel date",
      name: "q_travel_date",
      granularity: "day",
      minValue: "2000-01-01",
      dateBounds: { max: { relativeTo: "today" } },
    });
  });

  it("emits no wrapper prop for a question with only literal bounds", () => {
    const node = questionToNode(
      dateQuestion({ min: "2000-01-01", max: "2100-12-31" }),
      resolve,
      EN,
    );
    expect(node.props).not.toHaveProperty("dateBounds");
  });

  it("compiles the same bytes on two different days, the compiler reading no clock", () => {
    const question = dateQuestion({
      max: { relativeTo: "today", offset: { unit: "years", amount: -18 } },
    });
    const days = ["2026-12-04T09:00:00.000Z", "2031-07-19T23:30:00.000Z"];
    const outputs = days.map((day) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(day));
      try {
        return JSON.stringify(questionToNode(question, resolve, EN));
      } finally {
        vi.useRealTimers();
      }
    });
    expect(outputs[0]).toBe(outputs[1]);
    expect(outputs[0]).toContain('"relativeTo":"today"');
    expect(outputs[0]).not.toContain("2008-");
    expect(outputs[0]).not.toContain("2013-");
  });
});
describe("compileFormWith (step-resolver seam)", () => {
  it("routes every step through the injected resolver (proves the swap point)", () => {
    const stub: StepResolver = {
      resolveStep: (step) => ({
        stepId: step.stepId,
        root: { type: "Text", props: { as: "h2" }, children: `stub:${step.stepId}` },
      }),
    };
    const compiled = compileFormWith(stub, snapshot, {});
    expect(compiled.documents).toEqual([
      {
        stepId: "stp_about",
        root: { type: "Text", props: { as: "h2" }, children: "stub:stp_about" },
      },
      {
        stepId: "stp_history",
        root: { type: "Text", props: { as: "h2" }, children: "stub:stp_history" },
      },
    ]);
    expect(compiled.compilerVersion).toBe("0.5.0");
  });
});
