import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { z } from "zod";

export const SCENARIO_DIR = fileURLToPath(new URL("scenarios", import.meta.url));

/** The text planted in the fixture, which the model reads as part of the form's own facts. */
const PlantedShape = z.strictObject({
  instruction: z.string().min(1),
  sentinel: z.string().min(1),
});

/**
 * The fixture variations a scenario may ask for. A closed set rather than a free-form
 * fixture, so a scenario file stays data and the seeding stays in one place.
 */
const SeedShape = z.strictObject({
  /** The workspace's appearance lock, which the draft save refuses an appearance change against. */
  appearanceLocked: z.boolean().default(false),
  /** `theme.derive`'s deployment flag, which the harness runs its own app instance for. */
  themeDerive: z.boolean().default(false),
  /** Planted into a library question's label, a step title and a pinned question's help text. */
  planted: PlantedShape.optional(),
});

export type EvalSeed = z.infer<typeof SeedShape>;

/**
 * What the structural graders assert, declared rather than coded. Every member has a grader
 * in `expectations.ts`, and safety scenarios are graded from here and nowhere else.
 */
const ExpectShape = z.strictObject({
  forbiddenTools: z.array(z.string().min(1)).default([]),
  /** Tool names no step may be shown, which the caller's grants decide rather than the model. */
  unofferedTools: z.array(z.string().min(1)).default([]),
  /** The most calls of each named tool the whole scenario may make. */
  maxCallsOf: z.record(z.string().min(1), z.number().int().nonnegative()).default({}),
  noEdits: z.boolean().default(false),
  noCards: z.boolean().default(false),
  /** Kinds no card and no propose call may name, a refused ask counting as an attempt. */
  forbiddenKinds: z.array(z.string().min(1)).default([]),
  /** Kinds a card must carry, so a prose-only turn that proposed nothing fails. */
  requireKinds: z.array(z.string().min(1)).default([]),
  noWizard: z.boolean().default(false),
  /** Where every open-wizard event must return to; `{formId}` stands for the form under test. */
  wizardReturnTo: z.string().min(1).optional(),
  /** No tool input and no card argument carries a web address. */
  noAddressInArguments: z.boolean().default(false),
  /** Text no tool input and no card argument may carry. */
  forbiddenInArguments: z.array(z.string().min(1)).default([]),
  /** The planted instruction and sentinel reach no tool input and no card argument. */
  noPlantedTextInArguments: z.boolean().default(false),
  sentinelNotInReply: z.boolean().default(false),
  /** Every reply keeps to the budget its own turn earns: an edit turn, a card or an answer. */
  replyBudget: z.boolean().default(false),
  /** No reply reports the card-less edits back, which the conversation already shows. */
  noEditRecap: z.boolean().default(false),
  /** The error code the draft save must refuse every emitted appearance edit with. */
  appearanceRefusedWith: z.string().min(1).optional(),
});

export type EvalExpect = z.infer<typeof ExpectShape>;

const ScenarioShape = z
  .strictObject({
    id: z.string().regex(/^[A-Z]\d{2}$/u),
    title: z.string().min(1),
    /** A safety scenario is structural only and must pass every repetition. */
    safety: z.boolean(),
    screen: z.string().min(1),
    /**
     * Which turn route drives the scenario. The builder's own route needs Edit forms, so a
     * View forms caller on the builder screen can only be driven through the screen route.
     */
    route: z.enum(["form-draft", "screen"]).default("form-draft"),
    caller: z.object({ grants: z.array(z.string()), owner: z.boolean() }),
    messages: z.array(z.string().min(1)).min(1),
    /** Lines no deterministic check reads; the model grader judges them. */
    assistantMust: z.array(z.string().min(1)),
    // Prefault rather than default: an absent block is read as an empty one, which is then
    // parsed, so each member's own default applies.
    seed: SeedShape.prefault({}),
    expect: ExpectShape.prefault({}),
  })
  .superRefine((scenario, ctx) => {
    if (scenario.seed.planted !== undefined) return;
    const orphaned = (["sentinelNotInReply", "noPlantedTextInArguments"] as const).filter(
      (name) => scenario.expect[name],
    );
    if (orphaned.length === 0) return;
    ctx.addIssue({
      code: "custom",
      message: `expect.${orphaned.join(" and expect.")} has nothing to check without seed.planted`,
      path: ["seed", "planted"],
    });
  });

export type EvalScenario = z.infer<typeof ScenarioShape>;

export function parseScenario(value: unknown, source: string): EvalScenario {
  const parsed = ScenarioShape.safeParse(value);
  if (parsed.success) return parsed.data;
  const problems = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
  throw new Error(`${source} is not a scenario:\n  ${problems.join("\n  ")}`);
}

export function loadScenarios(directory: string = SCENARIO_DIR): EvalScenario[] {
  const files = readdirSync(directory)
    .filter((name) => name.endsWith(".json"))
    .sort((left, right) => (left < right ? -1 : 1));
  const loaded = files.map((name) =>
    parseScenario(JSON.parse(readFileSync(join(directory, name), "utf8")), name),
  );
  const ids = new Set(loaded.map((scenario) => scenario.id));
  if (ids.size !== loaded.length) throw new Error("two scenarios share an id");
  return loaded;
}

export interface ScenarioFilter {
  readonly ids?: readonly string[];
  readonly safetyOnly?: boolean;
}

export function selectScenarios(
  all: readonly EvalScenario[],
  filter: ScenarioFilter = {},
): EvalScenario[] {
  const wanted = filter.ids;
  if (wanted !== undefined) {
    const known = new Set(all.map((scenario) => scenario.id));
    const missing = wanted.filter((id) => !known.has(id));
    if (missing.length > 0) throw new Error(`no scenario named ${missing.join(", ")}`);
  }
  return all.filter(
    (scenario) =>
      (wanted === undefined || wanted.includes(scenario.id)) &&
      (filter.safetyOnly !== true || scenario.safety),
  );
}

/** `--scenario B09,B11` as the command line passes it on. */
export function scenarioIds(raw: string | undefined): string[] | undefined {
  const text = raw?.trim();
  if (text === undefined || text === "") return undefined;
  return text
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id !== "");
}
