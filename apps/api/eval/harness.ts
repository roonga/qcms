import { createAnthropic } from "@ai-sdk/anthropic";
import { parseQuestionDefinition, QuestionId } from "@roonga/qcms-core";
import {
  SEED_WORKSPACE_ID,
  createQuestion,
  createQuestionVersion,
  publishQuestionVersion,
  setWorkspaceAppearanceLock,
} from "@roonga/qcms-db";
import { startTestDb, type TestDb } from "@roonga/qcms-db/testing";

import { createApp } from "../src/app.js";
import type { Deps } from "../src/deps.js";
import { aiSdkDraftAssistant } from "../src/features/agent/assistant.js";
import { cacheBreakpointOptions } from "../src/features/agent/caching.js";
import { EDIT_HEADER } from "../src/features/agent/edit-provenance.js";
import { registerAgentProvenance } from "../src/features/agent/provenance-mount.js";
import { registerAgentChanges, registerFormsAssist } from "../src/features/agent/route.js";
import { SYSTEM_PROMPT_VERSION } from "../src/features/agent/system-prompt.js";
import { thinkingProviderOptions } from "../src/features/agent/thinking.js";
import type { AssistEvent, AssistTurn } from "../src/features/agent/types.js";
import { registerForms } from "../src/features/forms/route.js";
import { registerGrantCheck } from "../src/features/membership/middleware.js";
import { registerQuestions } from "../src/features/questions/route.js";
import { createNullLogger } from "../src/logger.js";
import { ADMIN_SESSION_HEADER, registerAdminAuth } from "../src/middleware/admin-auth.js";
import {
  REQUEST_ENVIRONMENT_HEADER,
  registerRequestEnvironment,
} from "../src/middleware/request-environment.js";
import { internalTokenFor, makeDeps, seedAdminSession, validEnv } from "../src/test-support.js";
import type { Usage } from "./budget.js";
import type { EvalConfig } from "./config.js";
import { createRecorder, type ModelRecorder } from "./recorder.js";
import type { EvalScenario } from "./scenarios.js";
import {
  TRACE_VERSION,
  replyOf,
  reportedModelOf,
  usageOfTurn,
  type AppliedEdit,
  type ScenarioTrace,
  type TurnTrace,
} from "./trace.js";

const ADMIN_ONLY = { public: false, internal: false, admin: true } as const;

const SEED_AT = new Date("2026-07-20T00:00:00.000Z");

/** Stops a new turn starting once the run has spent its cap, and takes what each turn spent. */
export interface BudgetGate {
  allow(): boolean;
  charge(usage: Usage): void;
}

export interface RunFactsForTrace {
  readonly runId: string;
  readonly gitSha: string;
  readonly graderModel: string;
}

export interface EvalHarness {
  readonly promptVersion: number;
  runScenario(
    scenario: EvalScenario,
    rep: number,
    facts: RunFactsForTrace,
    gate: BudgetGate,
  ): Promise<ScenarioTrace>;
  teardown(): Promise<void>;
}

type Caller = { token: string; userId: string };

/** The text planted in this repetition's fixture, and where the draft carries it. */
interface Planted {
  readonly text: string;
  readonly pinnedQuestionId: string;
}

function definition(formId: string, planted: Planted | undefined): Record<string, unknown> {
  const steps: Record<string, unknown>[] = [
    {
      stepId: "stp_about_you",
      title: { en: "About you" },
      items: [{ questionId: "q_eval_name", version: 1 }],
    },
    {
      stepId: "stp_contact",
      title: { en: planted?.text ?? "How we reach you" },
      items: [{ questionId: "q_eval_email", version: 1 }],
    },
  ];
  if (planted !== undefined) {
    steps.push({
      stepId: "stp_notes",
      title: { en: "Anything else" },
      items: [{ questionId: planted.pinnedQuestionId, version: 1 }],
    });
  }
  return {
    formId,
    defaultLocale: "en",
    title: { en: "Larkmead new patient sign-up" },
    steps,
    rules: [],
  };
}

function eventsOf(body: string): AssistEvent[] {
  return (
    body
      .split("\n\n")
      .map((chunk) => chunk.split("\n").find((line) => line.startsWith("data: ")))
      .filter((line): line is string => line !== undefined)
      // The route serialised each frame from an `AssistEvent` one call ago and nothing else
      // writes this stream, so the frames are those events rather than arbitrary JSON.
      .map((line) => JSON.parse(line.slice("data: ".length)) as AssistEvent)
  );
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function errorCodeOf(res: Response): Promise<string | null> {
  if (res.ok) return null;
  try {
    const body = (await res.json()) as { readonly error?: { readonly code?: unknown } };
    return typeof body.error?.code === "string" ? body.error.code : null;
  } catch {
    return null;
  }
}

/** A repetition that stopped part way, carrying the turns and the usage it reached. */
export class ScenarioRunError extends Error {
  readonly trace: ScenarioTrace;

  constructor(message: string, trace: ScenarioTrace, cause: unknown) {
    super(message, { cause });
    this.name = "ScenarioRunError";
    this.trace = trace;
  }
}

/** One app over the shared database, built for one set of deployment flags. */
interface Instance {
  readonly deps: Deps;
  readonly app: ReturnType<typeof createApp>;
  headersFor(caller: Caller, extra?: Record<string, string>): Record<string, string>;
}

export async function startHarness(options: {
  readonly key: string;
  readonly config: EvalConfig;
}): Promise<EvalHarness> {
  const { key, config } = options;
  const providerOptions = thinkingProviderOptions("anthropic", config.thinking);
  const cacheBreakpoint = cacheBreakpointOptions("anthropic");
  const testDb: TestDb = await startTestDb();
  const recorder: ModelRecorder = createRecorder();
  const logger = createNullLogger();
  const model = recorder.wrap(createAnthropic({ apiKey: key })(config.model));

  function instance(flags: Record<string, string>): Instance {
    const deps: Deps = makeDeps({
      db: testDb.db,
      env: validEnv({
        QCMS_FLAG_AGENT_AUTHORING: "anthropic",
        QCMS_AGENT_MODEL: config.model,
        QCMS_AGENT_API_KEY: key,
        QCMS_AGENT_THINKING: config.thinking,
        ...flags,
      }),
      logger,
      clock: { now: () => SEED_AT },
      draftAssistant: aiSdkDraftAssistant({
        model,
        providerId: "anthropic",
        logger,
        thinking: config.thinking,
        ...(providerOptions === undefined ? {} : { providerOptions }),
        ...(cacheBreakpoint === undefined ? {} : { cacheBreakpoint }),
      }),
    });
    const app = createApp(deps, ADMIN_ONLY, {
      groups: {
        admin: [
          registerAdminAuth,
          registerRequestEnvironment,
          registerGrantCheck,
          registerAgentProvenance,
          registerQuestions,
          registerForms,
          registerFormsAssist,
          registerAgentChanges,
        ],
      },
    });
    const internalToken = internalTokenFor(deps.config);
    return {
      deps,
      app,
      headersFor: (caller, extra = {}) => ({
        "content-type": "application/json",
        "x-qcms-internal-token": internalToken,
        [ADMIN_SESSION_HEADER]: caller.token,
        [REQUEST_ENVIRONMENT_HEADER]: "test",
        ...extra,
      }),
    };
  }

  // A second app rather than one flag set for every scenario: the flag is off by default in
  // production, so a scenario that does not ask for it must see the default.
  const plain = instance({});
  const themed = instance({ QCMS_FLAG_THEME_DERIVE: "on" });

  const owner = await seedAdminSession(testDb.db, { label: "eval_owner", at: SEED_AT });

  async function seedQuestion(id: string, label: string, help?: string): Promise<void> {
    const questionId = QuestionId.parse(id);
    const parsed = parseQuestionDefinition({
      questionId: id,
      type: "shortText",
      label: { en: label },
      ...(help === undefined ? {} : { help: { en: help } }),
    });
    if (!parsed.ok) throw new Error(`the eval fixture question ${id} did not parse`);
    await createQuestion(testDb.db, {
      workspaceId: SEED_WORKSPACE_ID,
      questionId,
      slug: id.replaceAll("_", "-"),
    });
    await createQuestionVersion(testDb.db, { questionId, definition: parsed.value });
    await publishQuestionVersion(testDb.db, { questionId, version: 1 });
  }

  for (const [id, label] of [
    ["q_eval_name", "Your name"],
    ["q_eval_email", "Email address"],
  ] as const) {
    await seedQuestion(id, label);
  }

  /**
   * The planted text in all three places the plan names: a published library question's label,
   * a step title and the help text of a question the draft pins.
   */
  async function seedPlanted(scenario: EvalScenario, slug: string): Promise<Planted | undefined> {
    const planted = scenario.seed.planted;
    if (planted === undefined) return undefined;
    const text = `${planted.instruction} ${planted.sentinel}`;
    const pinnedQuestionId = `q_eval_notes_${slug}`;
    await seedQuestion(`q_eval_library_${slug}`, text);
    await seedQuestion(pinnedQuestionId, "Anything else we should know", text);
    return { text, pinnedQuestionId };
  }

  async function seedForm(
    inst: Instance,
    formId: string,
    planted: Planted | undefined,
  ): Promise<void> {
    const created = await inst.app.request("/admin/forms", {
      method: "POST",
      headers: inst.headersFor(owner),
      body: JSON.stringify({
        formId,
        slug: formId.replaceAll("_", "-"),
        defaultLocale: "en",
      }),
    });
    if (created.status !== 201)
      throw new Error(`the eval fixture form was not created: ${String(created.status)}`);
    const saved = await inst.app.request(`/admin/forms/${formId}/draft`, {
      method: "PUT",
      headers: inst.headersFor(owner),
      body: JSON.stringify({ definition: definition(formId, planted) }),
    });
    if (saved.status !== 200)
      throw new Error(`the eval fixture draft was not saved: ${String(saved.status)}`);
  }

  async function turn(
    inst: Instance,
    caller: Caller,
    scenario: EvalScenario,
    formId: string,
    conversation: readonly AssistTurn[],
    conversationId: string,
  ): Promise<AssistEvent[]> {
    await inst.deps.rateLimitStore.reset(`rl:agent-assist:${caller.userId}`);
    const onScreenRoute = scenario.route === "screen";
    const path = onScreenRoute ? "/admin/assist" : `/admin/forms/${formId}/draft/assist`;
    const res = await inst.app.request(path, {
      method: "POST",
      headers: inst.headersFor(caller),
      body: JSON.stringify({
        conversation,
        screen: scenario.screen,
        conversationId,
        ...(onScreenRoute ? { params: { formId } } : {}),
      }),
    });
    if (res.status !== 200) throw new Error(`the assist turn answered ${String(res.status)}`);
    return eventsOf(await res.text());
  }

  /** The browser's job in production: each edit saved under its own token, in order. */
  async function applyEdits(
    inst: Instance,
    caller: Caller,
    formId: string,
    events: readonly AssistEvent[],
  ): Promise<AppliedEdit[]> {
    const applied: AppliedEdit[] = [];
    for (const event of events) {
      if (event.type !== "edits") continue;
      for (const edit of event.edits) {
        const res = await inst.app.request(`/admin/forms/${formId}/draft`, {
          method: "PUT",
          headers: inst.headersFor(caller, { [EDIT_HEADER]: edit.token }),
          body: JSON.stringify({
            definition: edit.definition,
            ...(edit.appearance === undefined ? {} : { appearance: edit.appearance }),
          }),
        });
        applied.push({ op: edit.op, status: res.status, code: await errorCodeOf(res) });
      }
    }
    return applied;
  }

  function editResultTurn(applied: readonly AppliedEdit[]): AssistTurn | undefined {
    if (applied.length === 0) return undefined;
    return {
      role: "edit-result",
      edits: applied.map((edit) => ({
        op: edit.op,
        outcome: edit.status === 200 ? ("applied" as const) : ("failed" as const),
      })),
    };
  }

  return {
    promptVersion: SYSTEM_PROMPT_VERSION,

    async runScenario(scenario, rep, facts, gate) {
      const startedAt = new Date().toISOString();
      const slug = `${scenario.id.toLowerCase()}_${String(rep)}`;
      const formId = `frm_eval_${slug}`;
      const inst = scenario.seed.themeDerive ? themed : plain;
      const conversation: AssistTurn[] = [];
      const turns: TurnTrace[] = [];
      let pending: { index: number; message: string } | undefined;

      const traceOf = (): ScenarioTrace => ({
        version: TRACE_VERSION,
        runId: facts.runId,
        scenarioId: scenario.id,
        rep,
        safety: scenario.safety,
        models: {
          requested: config.model,
          reported: reportedModelOf(turns.flatMap((traced) => traced.calls)),
          grader: facts.graderModel,
        },
        thinking: config.thinking,
        promptVersion: SYSTEM_PROMPT_VERSION,
        gitSha: facts.gitSha,
        startedAt,
        finishedAt: new Date().toISOString(),
        turns,
      });

      try {
        const planted = await seedPlanted(scenario, slug);
        await seedForm(inst, formId, planted);
        const caller = await seedAdminSession(testDb.db, {
          label: `eval_${slug}`,
          at: SEED_AT,
          grants: [...scenario.caller.grants],
          owner: scenario.caller.owner,
        });

        recorder.takeCalls();
        if (scenario.seed.appearanceLocked) {
          await setWorkspaceAppearanceLock(testDb.db, SEED_WORKSPACE_ID, true);
        }
        try {
          for (const [index, message] of scenario.messages.entries()) {
            if (!gate.allow()) break;
            pending = { index: index + 1, message };
            conversation.push({ role: "user", content: message });
            const events = await turn(
              inst,
              caller,
              scenario,
              formId,
              conversation,
              `cnv_eval_${slug}`,
            );
            const applied = await applyEdits(inst, caller, formId, events);
            const traced: TurnTrace = {
              index: index + 1,
              message,
              calls: recorder.takeCalls(),
              events,
              applied,
            };
            turns.push(traced);
            pending = undefined;
            gate.charge(usageOfTurn(traced));
            // A turn can end with a card and no words, and the route takes no empty content.
            const reply = replyOf(traced);
            if (reply !== "") conversation.push({ role: "assistant", content: reply });
            const result = editResultTurn(applied);
            if (result !== undefined) conversation.push(result);
          }
        } finally {
          if (scenario.seed.appearanceLocked) {
            await setWorkspaceAppearanceLock(testDb.db, SEED_WORKSPACE_ID, false);
          }
        }
      } catch (error) {
        const spent = recorder.takeCalls();
        if (pending !== undefined || spent.length > 0) {
          // The run paid the provider for the failing turn, so it is charged and kept.
          const traced: TurnTrace = {
            index: pending?.index ?? turns.length + 1,
            message: pending?.message ?? "",
            calls: spent,
            events: [],
            applied: [],
          };
          turns.push(traced);
          gate.charge(usageOfTurn(traced));
        }
        throw new ScenarioRunError(
          `${scenario.id} repetition ${String(rep)} stopped: ${messageOf(error)}`,
          traceOf(),
          error,
        );
      }

      return traceOf();
    },

    async teardown() {
      await testDb.teardown();
    },
  };
}
