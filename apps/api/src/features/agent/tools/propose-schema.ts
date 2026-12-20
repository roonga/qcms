/**
 * The propose tool's advertised schema, built per caller from what the grant filter
 * offered (section 6.1): an argument kind's environment member is narrowed to the
 * environments the caller holds the cell in. The API's authorisation at execution is the limit.
 */

import { z } from "zod";

import { ACTION_KINDS, actionKind } from "../actions/registry.js";
import type { ActionKindDef } from "../actions/types.js";
import type { OfferedActionKind } from "../grant-filter.js";
import { isHeldKind, Placement } from "../held-proposal.js";
import { argumentMembers, NamedStepReferenceSchema } from "./args-schema.js";
import { MAX_PLAN_TITLE } from "./plan-title.js";
import { MAX_PLAN_STEPS } from "./propose.js";

function isOptional(member: z.ZodType): boolean {
  return member.safeParse(undefined).success;
}

function environmentMember(
  def: ActionKindDef,
  name: string,
  environments: readonly string[],
): z.ZodType | undefined {
  if (def.environmentFrom !== "argument") return undefined;
  if (name !== (def.environmentArgument ?? "environment")) return undefined;
  if (environments.length === 0) return undefined;
  return z.enum([...environments] as [string, ...string[]]);
}

/** The arguments an earlier step's result can supply: every field some kind returns. */
const REFERENCEABLE_ARGUMENTS: ReadonlySet<string> = new Set(
  Object.values(ACTION_KINDS).flatMap((def) => def.references),
);

/**
 * One kind's arguments as the model is shown them. A referenceable member is optional here, and
 * the kind's own schema checks the folded step; every other member keeps its own `required`.
 */
function advertisedArgs(def: ActionKindDef, environments: readonly string[]): z.ZodType {
  const members: Record<string, z.ZodType> = {};
  for (const [name, member] of Object.entries(argumentMembers(def))) {
    const narrowed = environmentMember(def, name, environments) ?? member;
    const loosened = REFERENCEABLE_ARGUMENTS.has(name) && !isOptional(narrowed);
    members[name] = loosened ? narrowed.optional() : narrowed;
  }
  return z.strictObject(members);
}

function referenceableRequired(def: ActionKindDef): readonly string[] {
  return Object.entries(argumentMembers(def))
    .filter(([name, member]) => REFERENCEABLE_ARGUMENTS.has(name) && !isOptional(member))
    .map(([name]) => name);
}

function stepDescription(def: ActionKindDef): string {
  const required = referenceableRequired(def);
  return required.length === 0
    ? def.description
    : `${def.description} Required, in args or references: ${required.join(", ")}.`;
}

// Registered once, so every kind's `references` is one `$ref` in the advertised document.
const StepReferences = z.array(NamedStepReferenceSchema).meta({
  id: "StepReferences",
  description:
    "Arguments this step takes from an earlier step's result, at most one. An argument " +
    "named here is left out of args.",
});

const PLACEMENT_TEXT =
  "Where the question goes on the form once its card is confirmed: for question.create the " +
  "stepId (and position) of a step the draft has, or a newStep (stepId, title, position) to " +
  "make for it; { repin: true } for question.newVersion; nothing for question.saveDraft.";

function stepMember(entry: OfferedActionKind, placements: boolean): z.ZodType | undefined {
  const def = actionKind(entry.kind);
  if (def === undefined) return undefined;
  return z
    .strictObject({
      kind: z.literal(def.kind),
      args: advertisedArgs(def, entry.environments),
      references: StepReferences.optional(),
      ...(placements && isHeldKind(def.kind)
        ? { placement: Placement.optional().describe(PLACEMENT_TEXT) }
        : {}),
    })
    .describe(stepDescription(def));
}

/**
 * The step union for this caller. `undefined` means nothing is offered, which is what
 * leaves the propose tool out of the turn's tool set entirely.
 */
export function proposedStepSchema(
  offered: readonly OfferedActionKind[],
  placements = false,
): z.ZodType | undefined {
  const members = offered
    .map((entry) => stepMember(entry, placements))
    .filter((member): member is z.ZodType => member !== undefined);
  const [first, ...rest] = members;
  if (first === undefined) return undefined;
  return rest.length === 0 ? first : z.union([first, ...rest]);
}

/** `placements` is the builder's: its library steps say where each question goes. */
export function proposePlanSchema(
  offered: readonly OfferedActionKind[],
  placements = false,
): z.ZodType {
  const step = proposedStepSchema(offered, placements);
  // An empty object, so a screen that offers nothing still has a parseable schema; the
  // tool is not in the turn's tool set, so no call reaches it.
  if (step === undefined) return z.strictObject({});
  return z.strictObject({
    steps: z
      .array(step)
      .min(1)
      .max(MAX_PLAN_STEPS)
      .describe(
        "The steps in the order they run. A single action is a plan of one step. One plan, one Confirm.",
      ),
    thenAnother: z
      .boolean()
      .optional()
      .describe(
        "True only where something they asked for has to follow this card: a second card, " +
          "or an answer that needs what this card does, such as the address of a form it " +
          "puts live. Say one sentence about it before this one goes up. The screen gives " +
          "you a turn as soon as every step here has run, so you put that next card up or " +
          "give that answer yourself and the person does not have to ask again. Leave it " +
          "out otherwise: a card they did not ask for is never promised and never put up.",
      ),
    title: z
      .string()
      .max(MAX_PLAN_TITLE)
      .optional()
      .describe(
        "What this plan leaves behind, in a few plain words, which the card uses as its " +
          'heading: "Ask about allergies, then publish to test". Name the outcome rather ' +
          "than the last step. No id and none of the words you may never write to the " +
          "person, or the plan is refused. Leave it out and the card titles itself.",
      ),
  });
}
