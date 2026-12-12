import { describe, expect, it } from "vitest";

import type { PlanStep } from "../src/features/agent/tools/propose.js";
import { formIdFromSlug, resolveArgs, runCard, type StepRequest } from "./confirm.js";

function step(
  kind: string,
  args: Record<string, unknown>,
  extra: Partial<PlanStep> = {},
): PlanStep {
  // The runner reads kind, args, handOff and local; the rest of a plan step is the card's.
  return { kind, args, handOff: false, local: false, ...extra } as unknown as PlanStep;
}

describe("the id a create step gives its form", () => {
  it("follows the browser's rule: lower case, runs of anything else to one underscore, ends trimmed", () => {
    expect(formIdFromSlug("larkmead-first-appointment-1")).toBe("frm_larkmead_first_appointment_1");
    expect(formIdFromSlug(" Larkmead--Intake! ")).toBe("frm_larkmead_intake");
    expect(formIdFromSlug("---")).toBe("");
  });
});

describe("an argument naming an earlier step's result", () => {
  it("takes that result's field, and is undefined where the step reported none", () => {
    const args = { formId: { fromStep: 0, field: "formId" }, title: "Intake" };

    expect(resolveArgs(args, [{ formId: "frm_intake" }])).toEqual({
      formId: "frm_intake",
      title: "Intake",
    });
    expect(resolveArgs(args, [undefined])).toEqual({ formId: undefined, title: "Intake" });
  });
});

describe("confirming a card", () => {
  const create = step("form.create", { slug: "intake", defaultLocale: "en", workspaceId: "w" });
  const save = step("form.saveDraft", {
    formId: { fromStep: 0, field: "formId" },
    definition: { defaultLocale: "en", steps: [] },
  });

  it("runs every step in order under its own token index, a later one reading the create's id", async () => {
    const sent: { request: StepRequest; tokenStep: number }[] = [];

    const ran = await runCard([create, save], (request, tokenStep) => {
      sent.push({ request, tokenStep });
      return Promise.resolve({ status: request.method === "POST" ? 201 : 200, body: {} });
    });

    expect(
      sent.map((entry) => [entry.request.method, entry.request.path, entry.tokenStep]),
    ).toEqual([
      ["POST", "/admin/forms", 0],
      ["PUT", "/admin/forms/frm_intake/draft", 1],
    ]);
    expect(sent[0]?.request.body).toEqual({
      formId: "frm_intake",
      slug: "intake",
      defaultLocale: "en",
      workspaceId: "w",
    });
    expect(sent[1]?.request.body).toEqual({
      definition: { defaultLocale: "en", steps: [], formId: "frm_intake" },
    });
    expect(ran.steps.map((entry) => entry.outcome)).toEqual(["done", "done"]);
    expect(ran.confirmed[0]?.formId).toBe("frm_intake");
  });

  it("stops at a failed step, and at a kind it cannot run, telling the turn the rest never ran", async () => {
    const refused = await runCard([create, save], () =>
      Promise.resolve({ status: 409, body: null }),
    );
    expect(refused.steps.map((entry) => entry.outcome)).toEqual(["failed", "not-run"]);

    const unknown = await runCard([create, step("webhook.create", {}), save], () =>
      Promise.resolve({ status: 201, body: {} }),
    );
    expect(unknown.steps.map((entry) => entry.outcome)).toEqual(["done", "not-run", "not-run"]);
    expect(unknown.confirmed.map((entry) => entry.status)).toEqual([201, null, null]);
  });
});
