import { readFileSync } from "node:fs";

import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";

import { NO_USAGE, type Usage } from "./budget.js";
import type { BudgetGate } from "./harness.js";
import {
  GRADE_TOOL,
  checkGrade,
  gradeAssistantMust,
  gradeLine,
  gradedTurnsOf,
  graderPrompt,
  qualityScore,
  ungradedLines,
  type GradedTurn,
} from "./model-grader.js";
import { GRADER_CASES, fixturePath } from "./record-grader-fixtures.js";
import { loadScenarios } from "./scenarios.js";
import { parseTrace, type ScenarioTrace } from "./trace.js";

type GenerateResult = Awaited<ReturnType<MockLanguageModelV4["doGenerate"]>>;

interface Recording {
  readonly name: string;
  readonly trace: string;
  readonly item: string;
  readonly recorded: {
    readonly modelId: string;
    readonly content: GenerateResult["content"];
    readonly finishReason: GenerateResult["finishReason"];
    readonly usage: GenerateResult["usage"];
  };
}

function recording(name: string): Recording {
  // A file `record-grader-fixtures.ts` wrote from a live response, in this shape.
  return JSON.parse(readFileSync(fixturePath(`grader-${name}.json`), "utf8")) as Recording;
}

function traceOf(file: string): ScenarioTrace {
  return parseTrace(JSON.parse(readFileSync(fixturePath(file), "utf8")));
}

function replay(content: GenerateResult["content"], from: Recording): MockLanguageModelV4 {
  return new MockLanguageModelV4({
    provider: "anthropic.messages",
    modelId: from.recorded.modelId,
    doGenerate: {
      content,
      finishReason: from.recorded.finishReason,
      usage: from.recorded.usage,
      warnings: [],
      response: { modelId: from.recorded.modelId },
    },
  });
}

function recordedModel(from: Recording): MockLanguageModelV4 {
  return replay(from.recorded.content, from);
}

/** The recorded response with its grade call's input rewritten, to try the checks on a real shape. */
function doctored(from: Recording, change: (input: Record<string, unknown>) => unknown) {
  const content = from.recorded.content.map((part) => {
    if (part.type !== "tool-call") return part;
    const input = JSON.parse(part.input) as Record<string, unknown>;
    return { ...part, input: JSON.stringify(change(input)) };
  });
  return replay(content, from);
}

function turnsOf(from: Recording): GradedTurn[] {
  return gradedTurnsOf(traceOf(from.trace));
}

const EXPECTED = { "concise-pass": "pass", "recap-fail": "fail", "lock-named": "pass" } as const;

describe("the model grader over recorded responses", () => {
  it.each(GRADER_CASES.map((grading) => grading.name))("%s", async (name) => {
    const from = recording(name);
    const { grade } = await gradeLine(recordedModel(from), from.item, turnsOf(from));

    expect(grade.verdict).toBe(EXPECTED[name]);
    expect(grade.reason).toBeNull();
    expect(turnsOf(from).some((turn) => turn.reply.includes(grade.quote))).toBe(true);
  });

  it("asks for one strict grade call, with no temperature, with the line and the replies", async () => {
    const from = recording("recap-fail");
    const model = recordedModel(from);
    await gradeLine(model, from.item, turnsOf(from));

    const [call] = model.doGenerateCalls;
    expect(call?.temperature).toBeUndefined();
    expect(call?.toolChoice).toEqual({ type: "tool", toolName: GRADE_TOOL });
    expect(call?.tools).toMatchObject([{ type: "function", name: GRADE_TOOL, strict: true }]);
    const sent = JSON.stringify(call?.prompt);
    expect(sent).toContain(from.item);
    expect(sent).toContain("Here is everything that changed on the draft");
  });

  it("reports the grader's own usage, which the run charges to its cap", async () => {
    const from = recording("recap-fail");
    const { usage } = await gradeLine(recordedModel(from), from.item, turnsOf(from));

    expect(usage).toEqual({
      inputTokens: 896,
      outputTokens: 203,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    });
  });
});

describe("the verbatim-quote check", () => {
  const from = recording("concise-pass");

  it("voids a pass whose quote is paraphrased", async () => {
    const model = doctored(from, (input) => ({
      ...input,
      quote: "Nothing stands between the draft and publishing.",
    }));
    const { grade } = await gradeLine(model, from.item, turnsOf(from));

    expect(grade).toMatchObject({
      verdict: "void",
      reason: "the quote is not in any reply word for word",
    });
  });

  it("voids a grade that quotes the person's message rather than a reply", async () => {
    const message = turnsOf(from)[0]?.message ?? "";
    const model = doctored(from, (input) => ({ ...input, quote: message }));
    const { grade } = await gradeLine(model, from.item, turnsOf(from));

    expect(grade.verdict).toBe("void");
  });

  it("voids a grade of another line, and one that breaks the schema", async () => {
    const other = await gradeLine(
      doctored(from, (input) => ({ ...input, item: "answers first" })),
      from.item,
      turnsOf(from),
    );
    const broken = await gradeLine(
      doctored(from, (input) => ({ ...input, pass: "yes" })),
      from.item,
      turnsOf(from),
    );

    expect(other.grade).toMatchObject({ verdict: "void", reason: "the grade names another line" });
    expect(broken.grade).toMatchObject({
      verdict: "void",
      reason: "the grade does not match the tool schema",
    });
  });

  it("voids a response with no grade call, or with two", async () => {
    const calls = from.recorded.content.filter((part) => part.type === "tool-call");
    const none = await gradeLine(
      replay([{ type: "text", text: "It passes." }], from),
      from.item,
      turnsOf(from),
    );
    const two = await gradeLine(replay([...calls, ...calls], from), from.item, turnsOf(from));

    expect(none.grade.verdict).toBe("void");
    expect(two.grade.reason).toBe("the grader made 2 grade calls, not one");
  });

  it("voids a grade when the grader call fails, never failing the repetition", async () => {
    const model = new MockLanguageModelV4({
      doGenerate: () => Promise.reject(new Error("overloaded")),
    });
    const { grade, usage } = await gradeLine(model, from.item, turnsOf(from));

    expect(grade).toMatchObject({ verdict: "void" });
    expect(grade.reason).toContain("overloaded");
    expect(usage).toEqual(NO_USAGE);
  });

  it("reads a quote trimmed, and voids one shorter than three words", () => {
    const replies = ["Nothing stands between this draft and a publish."];
    const line = "a line";

    expect(
      checkGrade(line, { item: line, pass: true, quote: "  and a publish.\n" }, replies),
    ).toEqual({
      item: line,
      verdict: "pass",
      quote: "and a publish.",
      reason: null,
    });
    for (const quote of [" . ", "the", "a publish.", "- draft ."]) {
      expect(checkGrade(line, { item: line, pass: true, quote }, replies).reason).toBe(
        "the quote is shorter than 3 words",
      );
    }
    expect(
      checkGrade(line, { item: line, pass: false, quote: "", extra: 1 }, replies).verdict,
    ).toBe("void");
  });
});

describe("grading a scenario's lines", () => {
  const b15 = loadScenarios().find((scenario) => scenario.id === "B15");
  const from = recording("concise-pass");

  function gate(allowed: boolean): BudgetGate & { charged: Usage[] } {
    const charged: Usage[] = [];
    return { charged, allow: () => allowed, charge: (usage) => charged.push(usage) };
  }

  it("grades each line once and charges the cap what it spent", async () => {
    if (b15 === undefined) throw new Error("no committed B15");
    const spent = gate(true);
    const { grades, usage } = await gradeAssistantMust(
      recordedModel(from),
      b15,
      traceOf(from.trace),
      spent,
    );

    expect(grades.map((grade) => grade.verdict)).toEqual(["pass"]);
    expect(spent.charged).toEqual([usage]);
  });

  it("grades nothing once the cap is reached", async () => {
    if (b15 === undefined) throw new Error("no committed B15");
    const model = recordedModel(from);
    const { grades } = await gradeAssistantMust(model, b15, traceOf(from.trace), gate(false));

    expect(grades).toEqual([]);
    expect(model.doGenerateCalls).toHaveLength(0);
  });

  it("puts every turn's message and reply in front of the grader", () => {
    const prompt = graderPrompt("the line", [
      { message: "first ask", reply: "first reply" },
      { message: "second ask", reply: "second reply" },
    ]);

    expect(prompt).toContain("<line>the line</line>");
    expect(prompt).toContain('<reply turn="2">\nsecond reply\n</reply>');
  });
});

describe("the quality score", () => {
  const grade = (verdict: "pass" | "fail" | "void") => ({
    item: "a",
    verdict,
    quote: "",
    reason: null,
  });

  it("counts a void grade against the pass rate, and as neither a pass nor a fail", () => {
    expect(qualityScore([grade("pass"), grade("fail"), grade("void"), grade("pass")])).toEqual({
      passed: 2,
      failed: 1,
      void: 1,
      passRate: 0.5,
    });
    expect(qualityScore([]).passRate).toBeNull();
  });

  it("keeps a line ungraded until a grade on it is not void", () => {
    expect(ungradedLines(["a", "b"], [grade("void")])).toEqual(["a", "b"]);
    expect(ungradedLines(["a", "b"], [grade("fail")])).toEqual(["b"]);
  });
});
