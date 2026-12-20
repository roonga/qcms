import { describe, expect, it, vi } from "vitest";

import { parseFormDefinition, type FormDefinition } from "@roonga/qcms-core";

import { createNullLogger } from "../../../logger.js";
import { builderTurnContext, recordingLogger, validEnv } from "../../../test-support.js";
import { loadConfig } from "../../../config.js";
import { aiSdkDraftAssistant, selectDraftAssistant } from "../assistant.js";
import { fakeAssistantModel } from "../fake-model.js";
import { collectRefs } from "./tool-schema.js";
import {
  AGENT_BUILDER_TOOL_NAMES,
  AGENT_PROPOSE_TOOL_NAMES,
  AGENT_READ_TOOL_NAMES,
  AGENT_TOOL_NAMES,
  agentToolJsonSchemas,
  agentToolSet,
  createProposalState,
  isAgentToolName,
  runAgentTool,
  ToolNotAllowedError,
} from "./registry.js";
import { QUESTION_RECIPE_TYPES } from "../prompts/prompts.generated.js";
import type { AgentContext, AssistContext, AssistEvent } from "../types.js";

const FORBIDDEN = [
  "publish_form",
  "erase_session",
  "mint_link",
  "configure_webhook",
  "read_responses",
  "list_submissions",
  "export_responses",
  "delete_form",
] as const;

function draftFixture(): FormDefinition {
  const parsed = parseFormDefinition({
    formId: "frm_quote",
    defaultLocale: "en",
    title: { en: "Quote" },
    steps: [{ stepId: "stp_a", title: { en: "A" }, items: [{ questionId: "q_a", version: 1 }] }],
    rules: [],
  });
  if (!parsed.ok) throw new Error("fixture draft invalid");
  return parsed.value;
}

function contextFixture(message: string): AssistContext {
  return {
    draft: draftFixture(),
    questionLibrary: { search: () => Promise.resolve([]) },
    conversation: [{ role: "user", content: message }],
    validate: () => Promise.resolve({ issues: [], warnings: [] }),
    maxSteps: 8,
  };
}

describe("the agent tool registry", () => {
  it("names every tool the door may dispatch, and nothing else", () => {
    expect([...AGENT_TOOL_NAMES].sort()).toEqual([
      "count_dead_letters",
      "count_links",
      "count_responses",
      "delivery_status",
      "diff_form_versions",
      "diff_question_versions",
      "edit_appearance",
      "edit_copy",
      "edit_question",
      "edit_rule",
      "edit_step",
      "list_erasures",
      "list_form_versions",
      "list_links",
      "list_questions",
      "list_releases",
      "list_responses",
      "list_webhooks",
      "list_workspaces",
      "open_publish_wizard",
      "project_draft",
      "propose_draft",
      "propose_plan",
      "propose_questions",
      "question_recipes",
      "read_form",
      "read_question",
      "read_tombstone",
      "read_workspace",
      "search_forms",
      "search_question_library",
      "test_rule",
      "validate_draft",
    ]);
  });

  it("splits the propose tool and the builder's tools from the read tools", () => {
    expect([...AGENT_PROPOSE_TOOL_NAMES]).toEqual(["propose_plan"]);
    expect([...AGENT_BUILDER_TOOL_NAMES]).toEqual([
      "edit_question",
      "edit_step",
      "edit_rule",
      "edit_copy",
      "edit_appearance",
      "open_publish_wizard",
    ]);
    expect(
      [...AGENT_READ_TOOL_NAMES, ...AGENT_PROPOSE_TOOL_NAMES, ...AGENT_BUILDER_TOOL_NAMES].sort(),
    ).toEqual([...AGENT_TOOL_NAMES].sort());
  });

  it("offers the provider the current screen's list and nothing else", () => {
    const offered = Object.keys(
      agentToolSet(builderTurnContext(contextFixture("hi")), createProposalState()),
    );

    expect([...offered].sort()).toEqual([
      "propose_draft",
      "propose_plan",
      "propose_questions",
      "search_question_library",
      "validate_draft",
    ]);
    for (const forbidden of FORBIDDEN) {
      expect(offered).not.toContain(forbidden);
    }
  });

  it("refuses every forbidden verb at the single dispatch door", async () => {
    const ctx = contextFixture("hi");
    const state = createProposalState();
    for (const forbidden of FORBIDDEN) {
      expect(isAgentToolName(forbidden)).toBe(false);
      await expect(
        runAgentTool(forbidden, {}, builderTurnContext(ctx), state),
      ).rejects.toBeInstanceOf(ToolNotAllowedError);
    }
  });

  it("still dispatches an allowlisted verb (so the refusal above is not vacuous)", async () => {
    const ctx = contextFixture("hi");
    const state = createProposalState();
    await expect(
      runAgentTool("validate_draft", {}, builderTurnContext(ctx), state),
    ).resolves.toMatchObject({ valid: true });
  });

  it("hands the model the warnings without letting them decide publishability", async () => {
    const warning = {
      code: "PATTERN_CLASS_SET_AMBIGUOUS" as const,
      message: "This pattern's character class is ambiguous.",
      path: { question: "q_a" as never },
    };
    const ctx: AssistContext = {
      ...contextFixture("hi"),
      validate: () => Promise.resolve({ issues: [], warnings: [warning] }),
    };
    const state = createProposalState();
    await expect(
      runAgentTool("validate_draft", {}, builderTurnContext(ctx), state),
    ).resolves.toEqual({ valid: true, issues: [], warnings: [warning] });
  });
});

describe("the question-type recipe lookup", () => {
  const turn = (): AgentContext =>
    ({
      tools: ["question_recipes"],
      authorize: () => Promise.resolve(),
    }) as unknown as AgentContext;

  const look = async (types: unknown): Promise<{ recipes: { type: string; guidance: string }[] }> =>
    (await runAgentTool("question_recipes", { types }, turn(), createProposalState())) as {
      recipes: { type: string; guidance: string }[];
    };

  it("returns one recipe per type asked for, in the order asked", async () => {
    const { recipes } = await look(["none-of-the-above", "date-of-birth"]);

    expect(recipes.map((entry) => entry.type)).toEqual(["none-of-the-above", "date-of-birth"]);
    expect(recipes[0]?.guidance).toContain("None of the above");
    expect(recipes[1]?.guidance).toContain("Date of birth");
  });

  it("collapses a type asked for twice, so one lookup cannot pay for the same text", async () => {
    expect((await look(["postcode", "postcode"])).recipes).toHaveLength(1);
  });

  it("refuses a type no recipe file backs, rather than answering with nothing", async () => {
    await expect(look(["date-of-birth-ish"])).rejects.toThrow();
    await expect(look([])).rejects.toThrow();
  });

  it("advertises the generated index as its enum, so the two cannot drift", async () => {
    const schema = (await agentToolJsonSchemas()).question_recipes as {
      properties: { types: { items: { enum: string[] } } };
    };

    expect(schema.properties.types.items.enum).toEqual([...QUESTION_RECIPE_TYPES]);
  });

  it("reaches every recipe the index names", async () => {
    for (const type of QUESTION_RECIPE_TYPES) {
      const { recipes } = await look([type]);
      expect(recipes[0]?.guidance.length, type).toBeGreaterThan(200);
    }
  });
});

describe("a scripted rogue model", () => {
  async function runRogue(
    script: string,
  ): Promise<{ events: AssistEvent[]; lines: Record<string, unknown>[] }> {
    const { logger, lines } = recordingLogger();
    const assistant = aiSdkDraftAssistant({
      model: fakeAssistantModel(),
      providerId: "fake",
      logger,
    });
    const events: AssistEvent[] = [];
    for await (const event of assistant.assist(
      builderTurnContext(contextFixture(`#qcms-fake:${script} do it`)),
      new AbortController().signal,
    )) {
      events.push(event);
    }
    return { events, lines };
  }

  it.each([
    ["rogue-publish", "publish_form"],
    ["rogue-erase", "erase_session"],
    ["rogue-webhook", "configure_webhook"],
    ["rogue-responses", "read_responses"],
  ])("is refused when it attempts %s", async (script, tool) => {
    const { events, lines } = await runRogue(script);

    expect(events.find((e) => e.type === "tool-rejected")).toEqual({
      type: "tool-rejected",
      tool,
    });
    expect(events.find((e) => e.type === "error")).toMatchObject({ code: "REFUSED" });
    const logged = JSON.stringify(lines);
    expect(logged).toContain("draft assistant tool call rejected");
    expect(logged).toContain(tool);

    expect(events.filter((e) => e.type === "plan")).toHaveLength(0);
  });
});

describe("the assist context", () => {
  it("carries no capability that could reach respondent data", () => {
    const ctx = contextFixture("hi");
    expect(Object.keys(ctx).sort()).toEqual([
      "conversation",
      "draft",
      "maxSteps",
      "questionLibrary",
      "validate",
    ]);
    expect(Object.keys(ctx.questionLibrary)).toEqual(["search"]);
  });

  it("never lets a tool result carry an answer value", async () => {
    const ctx: AssistContext = {
      ...contextFixture("hi"),
      questionLibrary: {
        search: () =>
          Promise.resolve([
            {
              questionId: "q_a" as never,
              slug: "a",
              version: 1,
              definition: { questionId: "q_a", type: "boolean", label: { en: "A" } } as never,
              // A hostile field the projection must drop.
              answerValue: "SECRET-ANSWER-VALUE",
            } as never,
          ]),
      },
    };
    const result = await runAgentTool(
      "search_question_library",
      { limit: 5 },
      builderTurnContext(ctx),
      createProposalState(),
    );
    expect(JSON.stringify(result)).not.toContain("SECRET-ANSWER-VALUE");
  });
});

describe("the configured selector", () => {
  it("returns an inert assistant that says so when the flag is none", async () => {
    const config = loadConfig(validEnv());
    expect(config.agent.provider).toBe("none");
    const events: AssistEvent[] = [];
    for await (const event of selectDraftAssistant(config, createNullLogger()).assist(
      builderTurnContext(contextFixture("hi")),
      new AbortController().signal,
    )) {
      events.push(event);
    }
    expect(events).toEqual([
      {
        type: "error",
        code: "PROVIDER_ERROR",
        message: "Agent-assisted authoring is not enabled on this deployment.",
      },
    ]);
  });

  it("returns a working assistant when the flag names the fake provider", async () => {
    const config = loadConfig(validEnv({ QCMS_FLAG_AGENT_AUTHORING: "fake" }));
    const events: AssistEvent[] = [];
    for await (const event of selectDraftAssistant(config, createNullLogger()).assist(
      builderTurnContext(contextFixture("build me something")),
      new AbortController().signal,
    )) {
      events.push(event);
    }
    expect(events.some((e) => e.type === "usage")).toBe(true);
  });
});

/**
 * The schema the provider receives. The fake provider never reads a tool schema, so only
 * converting it here catches a document strict engines reject.
 */
describe("every emitted tool schema is one a provider can convert", () => {
  it("names every tool in the allowlist and nothing else", async () => {
    const schemas = await agentToolJsonSchemas();
    expect(Object.keys(schemas).sort()).toEqual([...AGENT_TOOL_NAMES].sort());
  });

  it("resolves every $ref inside the document it ships", async () => {
    // The dangling half of the defect: the conversion hoisted the recursive
    // `Condition` into a block, and a reader that did not carry the block with
    // the schema was left holding a pointer to nothing.
    const schemas = await agentToolJsonSchemas();
    for (const [name, schema] of Object.entries(schemas)) {
      for (const { ref, resolves } of collectRefs(schema)) {
        expect(resolves, `${name} ships a $ref to ${ref} that resolves to nothing`).toBe(true);
      }
    }
  });

  it("uses the $defs spelling, never draft-07 definitions", async () => {
    // LM Studio reads `$defs` while Zod writes `definitions`, so the $ref resolves to nothing.
    // A resolve check alone passes on that document; the spelling assertion catches it.
    const schemas = await agentToolJsonSchemas();
    for (const [name, schema] of Object.entries(schemas)) {
      expect(JSON.stringify(schema), `${name} emits a draft-07 definitions block`).not.toContain(
        '"definitions"',
      );
    }
  });

  it("ships no reference cycle", async () => {
    // A recursive $ref is unconvertible for providers that resolve by inlining; the AI SDK's
    // Google provider refuses it outright.
    const schemas = await agentToolJsonSchemas();
    for (const [name, schema] of Object.entries(schemas)) {
      const defs = (schema.$defs ?? {}) as Record<string, unknown>;
      const edges = new Map<string, string[]>();
      for (const [entry, body] of Object.entries(defs)) {
        edges.set(
          entry,
          collectRefs(body as Parameters<typeof collectRefs>[0]).map((r) =>
            r.ref.slice(r.ref.lastIndexOf("/") + 1),
          ),
        );
      }
      const state = new Map<string, "open" | "done">();
      const visit = (node: string, trail: string[]): void => {
        if (state.get(node) === "done") return;
        expect(
          state.get(node),
          `${name}: reference cycle ${[...trail, node].join(" -> ")}`,
        ).not.toBe("open");
        state.set(node, "open");
        for (const next of edges.get(node) ?? []) visit(next, [...trail, node]);
        state.set(node, "done");
      };
      for (const entry of edges.keys()) visit(entry, []);
    }
  });

  it("still validates against the kernel's own schema, not the bounded one", () => {
    // The tool set's `validate` is the untouched Zod schema, so a draft the bounded document
    // does not describe is still accepted and one the kernel rejects is still rejected.
    const set = agentToolSet(builderTurnContext(contextFixture("x")), createProposalState());
    const schema = (set.propose_draft as { inputSchema: { validate?: unknown } }).inputSchema;
    expect(typeof schema.validate).toBe("function");
    const validate = schema.validate as (v: unknown) => { success: boolean };
    expect(validate({ definition: { formId: "not a form" } }).success).toBe(false);
    expect(validate({ definition: draftFixture() }).success).toBe(true);
  });
});

describe("the propose tool's step references", () => {
  function proposeContext(): { readonly ctx: AgentContext; readonly seen: unknown[] } {
    const seen: unknown[] = [];
    const base = builderTurnContext(contextFixture("hi"));
    const ctx = {
      ...base,
      builder: undefined,
      tools: [...base.tools, "propose_plan"],
      propose: vi.fn((input: unknown) => {
        seen.push(input);
        return Promise.resolve({ ok: false as const, reason: "stopped here" });
      }),
    } as unknown as AgentContext;
    return { ctx, seen };
  }

  it("folds each reference into the args the plan carries", async () => {
    const { ctx, seen } = proposeContext();
    await runAgentTool(
      "propose_plan",
      {
        steps: [
          { kind: "form.publish", args: { formId: "frm_a", environment: "test" } },
          {
            kind: "form.release",
            args: { formId: "frm_a", environment: "prod" },
            references: [{ argument: "version", fromStep: 0, field: "version" }],
          },
        ],
      },
      ctx,
      createProposalState(),
    );
    expect((seen[0] as { steps: unknown[] }).steps[1]).toEqual({
      kind: "form.release",
      args: { formId: "frm_a", environment: "prod", version: { fromStep: 0, field: "version" } },
    });
  });

  it("refuses an argument given both a value and a reference", async () => {
    const { ctx, seen } = proposeContext();
    const result = await runAgentTool(
      "propose_plan",
      {
        steps: [
          { kind: "form.publish", args: { formId: "frm_a", environment: "test" } },
          {
            kind: "form.release",
            args: { formId: "frm_a", environment: "prod", version: 1 },
            references: [{ argument: "version", fromStep: 0, field: "version" }],
          },
        ],
      },
      ctx,
      createProposalState(),
    );
    expect(result).toEqual({
      proposed: false,
      reason: expect.stringContaining(
        'Step 2 gives "version" both a value and a reference',
      ) as string,
    });
    expect(seen).toEqual([]);
  });

  it("refuses an argument named twice in references, by name", async () => {
    const { ctx, seen } = proposeContext();
    const result = await runAgentTool(
      "propose_plan",
      {
        steps: [
          { kind: "form.publish", args: { formId: "frm_a", environment: "test" } },
          {
            kind: "form.release",
            args: { formId: "frm_a", environment: "prod" },
            references: [
              { argument: "version", fromStep: 0, field: "version" },
              { argument: "version", fromStep: 0, field: "version" },
            ],
          },
        ],
      },
      ctx,
      createProposalState(),
    );
    expect(result).toEqual({
      proposed: false,
      reason: 'Step 2 names "version" in references more than once.',
    });
    expect(seen).toEqual([]);
  });
});
