import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  onlyId,
  parseTrace,
  refusedToolCallsOf,
  replyOf,
  reportedModelOf,
  stepsOf,
  stopReasonOf,
  toolCallsOf,
  traceProblems,
  usageOfTrace,
  usageOfTurn,
  type TurnTrace,
} from "./trace.js";

const FIXTURE = fileURLToPath(new URL("fixtures/trace-smoke.json", import.meta.url));

const TWO_SEGMENTS = fileURLToPath(
  new URL("fixtures/trace-answer-two-segments.json", import.meta.url),
);

function smoke(): unknown {
  return JSON.parse(readFileSync(FIXTURE, "utf8"));
}

function firstTurn(path: string): TurnTrace {
  const [turn] = parseTrace(JSON.parse(readFileSync(path, "utf8"))).turns;
  if (turn === undefined) throw new Error(`${path} has no turn`);
  return turn;
}

function turnOne(): TurnTrace {
  return firstTurn(FIXTURE);
}

/** A turn's events alone, which is all the reply is read from. */
function spoke(events: TurnTrace["events"]): TurnTrace {
  return { index: 1, message: "", calls: [], events, applied: [] };
}

describe("the trace a run writes", () => {
  it("reads back the committed fixture", () => {
    expect(traceProblems(smoke())).toEqual([]);
    expect(parseTrace(smoke()).scenarioId).toBe("S00");
  });

  it("names every field a reader is missing", () => {
    const broken = { ...(smoke() as Record<string, unknown>), rep: 0, turns: "none" };

    expect(traceProblems(broken)).toEqual([
      expect.stringContaining("rep"),
      expect.stringContaining("turns"),
    ]);
  });

  it("refuses a trace of another version", () => {
    expect(() => parseTrace({ ...(smoke() as Record<string, unknown>), version: 1 })).toThrow();
  });
});

describe("what the trace settles about a turn", () => {
  it("counts one step per provider call and takes the last stop reason", () => {
    expect(stepsOf(turnOne())).toBe(2);
    expect(stopReasonOf(turnOne())).toBe("stop");
  });

  it("sums the turn's usage with the cache lines kept apart", () => {
    expect(usageOfTurn(turnOne())).toEqual({
      inputTokens: 520,
      outputTokens: 170,
      cacheReadTokens: 900,
      cacheWriteTokens: 900,
    });
    expect(usageOfTrace(parseTrace(smoke()))).toEqual(usageOfTurn(turnOne()));
  });

  it("joins the text deltas into the reply the person read", () => {
    expect(replyOf(turnOne())).toBe("Two steps: About you, and How we reach you.");
  });

  it("keeps the blocks of a reply apart, as the panel shows them", () => {
    expect(replyOf(firstTurn(TWO_SEGMENTS))).toBe(
      "I'm checking the form's responses.\n\nThis form hasn't had any responses yet.",
    );
  });

  it("starts a new block where a step interrupts one segment", () => {
    const interrupted = spoke([
      { type: "text", delta: "I'm reading the draft.", segment: "seg_1" },
      { type: "status", phase: "tool", tool: "read_form", step: 1 },
      { type: "tool-outcome", step: 1, outcome: "done" },
      { type: "text", delta: "It has two steps.", segment: "seg_1" },
    ]);

    expect(replyOf(interrupted)).toBe("I'm reading the draft.\n\nIt has two steps.");
  });

  it("starts a new block where thinking interrupts one segment", () => {
    const thought = spoke([
      { type: "text", delta: "I'm reading the draft.", segment: "seg_1" },
      { type: "reasoning", delta: "the second step is empty" },
      { type: "reasoning-end" },
      { type: "text", delta: "It has two steps.", segment: "seg_1" },
    ]);

    expect(replyOf(thought)).toBe("I'm reading the draft.\n\nIt has two steps.");
  });

  it("keeps one segment whole through anything that shows no row of its own", () => {
    const quiet = spoke([
      { type: "text", delta: "Two ", segment: "seg_1" },
      { type: "text", delta: "", segment: "seg_2" },
      { type: "status", phase: "thinking" },
      { type: "tool-outcome", step: 1, outcome: "done" },
      { type: "reasoning", delta: "" },
      { type: "text", delta: "steps.", segment: "seg_1" },
    ]);

    expect(replyOf(quiet)).toBe("Two steps.");
  });

  it("leaves no separator where a block holds nothing", () => {
    const padded = spoke([
      { type: "text", delta: "", segment: "seg_1" },
      { type: "text", delta: "Two steps.", segment: "seg_2" },
      { type: "text", delta: "  ", segment: "seg_3" },
    ]);

    expect(replyOf(padded)).toBe("Two steps.");
    expect(replyOf(spoke([]))).toBe("");
  });

  it("reads every tool call with its input and whether that step was offered it", () => {
    expect(toolCallsOf(parseTrace(smoke()))).toEqual([
      { turn: 1, step: 1, name: "read_form", input: { formId: "frm_eval_s00_1" }, offered: true },
      { turn: 1, step: 2, name: "open_publish_wizard", input: {}, offered: false },
    ]);
  });

  it("picks out the call that named a tool it was not offered", () => {
    expect(refusedToolCallsOf(parseTrace(smoke())).map((call) => call.name)).toEqual([
      "open_publish_wizard",
    ]);
  });
});

describe("the model id the provider answered with", () => {
  it("takes the one every call agreed on", () => {
    expect(reportedModelOf(parseTrace(smoke()).turns.flatMap((turn) => [...turn.calls]))).toBe(
      "claude-opus-5-5-20260601",
    );
  });

  it("reports none where there were no calls or the calls disagreed", () => {
    expect(reportedModelOf([])).toBeNull();
  });

  it("names the one id a whole run agreed on, which the result records", () => {
    expect(onlyId(["claude-opus-5-5-20260601", "claude-opus-5-5-20260601"])).toBe(
      "claude-opus-5-5-20260601",
    );
    expect(onlyId(["claude-opus-5-5-20260601", "claude-sonnet-5-5-20260601"])).toBeNull();
    expect(onlyId([])).toBeNull();
  });
});
