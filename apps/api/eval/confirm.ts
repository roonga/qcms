import type { PlanStep } from "../src/features/agent/tools/propose.js";
import type { ActionStepResult } from "../src/features/agent/types.js";
import type { ConfirmedCard } from "./trace.js";

/** Mirrors `formIdFromSlug` in `apps/admin/lib/forms/draft.ts`, which the create step derives its id with. */
export function formIdFromSlug(slug: string): string {
  const collapsed = slug.toLowerCase().replaceAll(/[^a-z0-9]+/gu, "_");
  let start = 0;
  let end = collapsed.length;
  while (start < end && collapsed[start] === "_") start += 1;
  while (end > start && collapsed[end - 1] === "_") end -= 1;
  const core = collapsed.slice(start, end);
  return core === "" ? "" : `frm_${core}`;
}

type Result = Readonly<Record<string, unknown>>;

function isReference(value: unknown): value is { fromStep: number; field: string } {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    Object.keys(candidate).length === 2 &&
    typeof candidate["fromStep"] === "number" &&
    typeof candidate["field"] === "string"
  );
}

/** Mirrors `resolveArgs` in `apps/admin/lib/agent/runner.ts`: a reference takes an earlier step's result. */
export function resolveArgs(
  args: Readonly<Record<string, unknown>>,
  results: readonly (Result | undefined)[],
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(args).map(([name, value]) => [
      name,
      isReference(value) ? results[value.fromStep]?.[value.field] : value,
    ]),
  );
}

/** One step's request, as the browser's runner for that kind sends it. */
export interface StepRequest {
  readonly method: "POST" | "PUT";
  readonly path: string;
  readonly body: Record<string, unknown>;
  /** The result the step reports, from its arguments and the response body. */
  readonly result: (body: Record<string, unknown> | null) => Result;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function workspaceOf(args: Record<string, unknown>): Record<string, unknown> {
  return typeof args["workspaceId"] === "string" ? { workspaceId: args["workspaceId"] } : {};
}

/**
 * The kinds a confirmed card in a scenario runs, after `step-actions.ts`. Any other kind stops
 * the card there, which the turn after is told as not run.
 */
export function stepRequest(kind: string, args: Record<string, unknown>): StepRequest | undefined {
  switch (kind) {
    case "form.create": {
      const slug = text(args["slug"]).trim();
      const formId = formIdFromSlug(slug);
      return {
        method: "POST",
        path: "/admin/forms",
        body: {
          formId,
          slug,
          defaultLocale: text(args["defaultLocale"]).trim(),
          ...workspaceOf(args),
        },
        result: () => ({ formId, slug }),
      };
    }
    case "form.saveDraft": {
      const formId = text(args["formId"]);
      const definition = args["definition"];
      if (formId === "" || typeof definition !== "object" || definition === null) return undefined;
      return {
        method: "PUT",
        path: `/admin/forms/${formId}/draft`,
        body: { definition: { ...(definition as Record<string, unknown>), formId } },
        result: () => ({ formId }),
      };
    }
    case "question.create":
      return {
        method: "POST",
        path: "/admin/questions",
        body: {
          slug: text(args["slug"]).trim(),
          definition: args["definition"],
          ...workspaceOf(args),
        },
        result: (body) => ({
          questionId: body?.["questionId"],
          slug: body?.["slug"],
          version: (body?.["version"] as { readonly version?: unknown } | undefined)?.version ?? 1,
        }),
      };
    default:
      return undefined;
  }
}

export type SendStep = (
  request: StepRequest,
  tokenStep: number,
) => Promise<{ readonly status: number; readonly body: Record<string, unknown> | null }>;

export interface RanCard {
  readonly confirmed: ConfirmedCard[];
  readonly steps: ActionStepResult[];
}

type Ran = {
  readonly confirmed: ConfirmedCard;
  readonly reported: ActionStepResult;
  readonly result?: Result;
};

function notRun(kind: string): Ran {
  return {
    confirmed: { kind, outcome: "not-run", status: null, formId: null },
    reported: { kind, outcome: "not-run" },
  };
}

async function runStep(
  step: PlanStep,
  results: readonly (Result | undefined)[],
  tokenStep: number,
  send: SendStep,
): Promise<Ran> {
  if (step.handOff || step.local) return notRun(step.kind);
  const args = resolveArgs(step.args, results);
  if (Object.values(args).includes(undefined)) return notRun(step.kind);
  const request = stepRequest(step.kind, args);
  if (request === undefined) return notRun(step.kind);
  const answered = await send(request, tokenStep);
  const ok = answered.status >= 200 && answered.status < 300;
  const outcome = ok ? "done" : "failed";
  if (!ok) {
    return {
      confirmed: { kind: step.kind, outcome, status: answered.status, formId: null },
      reported: { kind: step.kind, outcome },
    };
  }
  const result = request.result(answered.body);
  const formId = step.kind === "form.create" ? text(result["formId"]) : null;
  return {
    confirmed: { kind: step.kind, outcome, status: answered.status, formId },
    reported: { kind: step.kind, outcome, result: allowlisted(result) },
    result,
  };
}

/**
 * Runs a card's steps in order as `runPlan` does: each under the card's token at its own token
 * index, references resolved from earlier results, stopping at the first that fails or that the
 * harness cannot run.
 */
export async function runCard(steps: readonly PlanStep[], send: SendStep): Promise<RanCard> {
  const confirmed: ConfirmedCard[] = [];
  const reported: ActionStepResult[] = [];
  const results: (Result | undefined)[] = [];
  let tokenStep = 0;
  let stopped = false;
  for (const step of steps) {
    const ran: Ran = stopped ? notRun(step.kind) : await runStep(step, results, tokenStep, send);
    if (!step.handOff && !step.local) tokenStep += 1;
    stopped = stopped || ran.confirmed.outcome !== "done";
    confirmed.push(ran.confirmed);
    reported.push(ran.reported);
    results.push(ran.result);
  }
  return { confirmed, steps: reported };
}

function allowlisted(result: Result): Record<string, string | number | boolean | undefined> {
  return Object.fromEntries(
    Object.entries(result).filter(
      (entry): entry is [string, string | number | boolean] =>
        typeof entry[1] === "string" ||
        typeof entry[1] === "number" ||
        typeof entry[1] === "boolean",
    ),
  );
}
