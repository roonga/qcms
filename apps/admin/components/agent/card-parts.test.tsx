import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { AgentPlanStep, AgentProposal } from "@/lib/forms/assist-stream";
import { t } from "@/lib/i18n/en";
import {
  initialCard,
  settleStep,
  startRun,
  startStep,
  type AgentCardView,
  type AgentStepView,
} from "@/lib/agent/plan-state";

import { ActionCard } from "./action-card";
import { stepRows } from "./card-parts";

const PROPOSED_AT = "2026-07-20T00:00:00.000Z";

function publish(questionId: string, overrides: Partial<AgentPlanStep> = {}): AgentPlanStep {
  return {
    kind: "question.publish",
    screen: "/questions/[questionId]",
    args: { questionId, version: 1 },
    environment: "test",
    handOff: false,
    local: false,
    card: {
      titleKey: "agent.card.question.publish.title",
      consequenceKeys: ["agent.card.question.publish.consequence"],
    },
    resultAllowlist: ["questionId", "version"],
    ...overrides,
  };
}

const SAVE_DRAFT: AgentPlanStep = {
  kind: "form.saveDraft",
  screen: "/forms/[formId]",
  args: { formId: "frm_quote", definition: { title: { en: "Quote" }, steps: [] } },
  environment: "test",
  handOff: false,
  local: false,
  card: {
    titleKey: "agent.card.form.saveDraft.title",
    consequenceKeys: ["agent.card.form.saveDraft.consequence"],
  },
  resultAllowlist: ["formId"],
};

const IDS = ["q_name", "q_email", "q_phone", "q_postcode", "q_age"];

function publishes(count: number): readonly AgentPlanStep[] {
  return IDS.slice(0, count).map((questionId) => publish(questionId));
}

function views(...states: readonly AgentStepView["state"][]): readonly AgentStepView[] {
  return states.map((state) => ({ state }));
}

function spans(
  steps: readonly AgentPlanStep[],
  held: readonly (AgentStepView | undefined)[] = [],
): readonly string[] {
  return stepRows(steps, held).map(({ start, length }) =>
    length === 1 ? String(start) : `${String(start)}-${String(start + length - 1)}`,
  );
}

describe("which steps of a plan share a row", () => {
  it("gives every step its own row in a plan that publishes no questions", () => {
    expect(spans([SAVE_DRAFT, SAVE_DRAFT, SAVE_DRAFT])).toEqual(["0", "1", "2"]);
  });

  it("leaves two question publishes on their own rows", () => {
    expect(spans(publishes(2))).toEqual(["0", "1"]);
  });

  it("folds three question publishes in a row into one", () => {
    expect(spans(publishes(3))).toEqual(["0-2"]);
  });

  it("folds the run and leaves the steps either side of it alone", () => {
    expect(spans([SAVE_DRAFT, ...publishes(4), SAVE_DRAFT])).toEqual(["0", "1-4", "5"]);
  });

  it("does not fold across another kind of step", () => {
    const [first, second, third, fourth] = publishes(4) as [
      AgentPlanStep,
      AgentPlanStep,
      AgentPlanStep,
      AgentPlanStep,
    ];
    expect(spans([first, second, SAVE_DRAFT, third, fourth])).toEqual(["0", "1", "2", "3", "4"]);
  });

  it("does not fold publishes that land in different environments", () => {
    const steps = [
      publish("q_name"),
      publish("q_email"),
      publish("q_phone", { environment: "prod" }),
      publish("q_postcode", { environment: "prod" }),
    ];
    expect(spans(steps)).toEqual(["0", "1", "2", "3"]);
  });

  it("reads a step with no view yet as waiting, so the run still folds", () => {
    expect(spans(publishes(3), [undefined, { state: "proposed" }])).toEqual(["0-2"]);
  });

  it("keeps a finished run folded", () => {
    expect(spans(publishes(3), views("done", "done", "done"))).toEqual(["0-2"]);
  });

  it("stands the running step on its own, between the finished run and the waiting one", () => {
    const held = views("done", "done", "done", "running", "proposed");
    expect(spans(publishes(5), held)).toEqual(["0-2", "3", "4"]);
  });

  it("unfolds a run that a failure stopped, so the failed step and each one not run can be seen", () => {
    const held = views("done", "failed", "not-run", "not-run", "not-run");
    expect(spans(publishes(5), held)).toEqual(["0", "1", "2", "3", "4"]);
  });

  it("never folds a cancelled or an expired run", () => {
    expect(spans(publishes(3), views("cancelled", "cancelled", "cancelled"))).toEqual([
      "0",
      "1",
      "2",
    ]);
    expect(spans(publishes(3), views("expired", "expired", "expired"))).toEqual(["0", "1", "2"]);
  });

  it("stands a step that has something of its own to say outside the run", () => {
    const held: readonly AgentStepView[] = [
      { state: "done" },
      { state: "done" },
      { state: "done" },
      { state: "done", message: "Already published." },
    ];
    expect(spans(publishes(4), held)).toEqual(["0-2", "3"]);
    const issue = { code: "QUESTION_INVALID", message: "No label." };
    expect(
      spans(publishes(3), [
        { state: "done" },
        { state: "done", issues: [issue] },
        { state: "done" },
      ]),
    ).toEqual(["0", "1", "2"]);
  });

  it("covers every step exactly once, in order", () => {
    const steps = [SAVE_DRAFT, ...publishes(5), SAVE_DRAFT];
    const rows = stepRows(steps, []);
    expect(rows.reduce((total, row) => total + row.length, 0)).toBe(steps.length);
    let next = 0;
    for (const row of rows) {
      expect(row.start).toBe(next);
      next += row.length;
    }
  });
});

function proposal(steps: readonly AgentPlanStep[]): AgentProposal {
  return {
    proposalId: "prp_run",
    token: "tok",
    steps,
    proposedAt: PROPOSED_AT,
    expiresAt: "2026-07-20T00:10:00.000Z",
    formId: "frm_quote",
    currentEnvironment: "test",
  };
}

const NAMES = new Map([
  ["q_name", "Full name"],
  ["q_email", "Email address"],
  ["q_phone", "Phone number"],
]);

function renderPlan(plan: AgentProposal, card: AgentCardView): HTMLElement {
  return render(
    <ActionCard
      proposal={plan}
      card={card}
      names={NAMES}
      onConfirm={() => undefined}
      onCancel={() => undefined}
      onStop={() => undefined}
    />,
  ).container;
}

function rows(container: HTMLElement): readonly Element[] {
  return [...container.querySelectorAll(".qcms-acard__steps > .qcms-acard__step")];
}

describe("a folded run of question publishes on the card", () => {
  const plan = proposal([
    SAVE_DRAFT,
    publish("q_name"),
    publish("q_email", { args: { questionId: "q_email", version: 3 } }),
    publish("q_phone"),
  ]);

  it("is one row that counts the questions and names each of them", () => {
    const [, run] = rows(renderPlan(plan, initialCard(plan)));
    expect(rows(renderPlan(plan, initialCard(plan)))).toHaveLength(2);
    expect(run?.getAttribute("data-run")).toBe("true");
    expect(run?.querySelector(".qcms-acard__what")?.textContent).toContain(
      t("agent.card.question.publishMany.title", { count: 3 }),
    );
    expect(
      [...(run?.querySelectorAll(".qcms-acard__run > li") ?? [])].map((li) => li.textContent),
    ).toEqual([
      "Full name",
      t("agent.card.question.publishMany.version", { question: "Email address", version: 3 }),
      "Phone number",
    ]);
  });

  it("numbers the run by the steps it stands for", () => {
    const [, run] = rows(renderPlan(plan, initialCard(plan)));
    expect(run?.querySelector(":scope > .qcms-acard__num")?.textContent).toBe("2");
    expect(run?.querySelector(".qcms-acard__what > .qcms-visually-hidden")?.textContent).toBe(
      "2-4. ",
    );
  });

  it("says once what publishing a question does", () => {
    const [, run] = rows(renderPlan(plan, initialCard(plan)));
    expect(
      [...(run?.querySelectorAll(".qcms-acard__effects > li") ?? [])].map((li) => li.textContent),
    ).toEqual([t("agent.card.question.publish.consequence")]);
  });

  it("still counts every step it stands for in the one Confirm", () => {
    const container = renderPlan(plan, initialCard(plan));
    expect(container.textContent).toContain("Confirm all 4 steps");
  });

  it("opens into a row per question while one of them is running", () => {
    const saved = settleStep(
      startRun(initialCard(plan)),
      0,
      SAVE_DRAFT,
      { outcome: "done", result: { formId: "frm_quote" } },
      PROPOSED_AT,
    );
    const container = renderPlan(plan, startStep(saved, 1));
    expect(rows(container)).toHaveLength(4);
    expect(container.querySelector("[data-run]")).toBeNull();
    expect(rows(container)[1]?.querySelector(".qcms-acard__state")?.textContent).toBe("Running");
  });
});

describe("what a safe, editable step does", () => {
  it("is help beside the step's title, not a line under it", () => {
    const plan = proposal([SAVE_DRAFT, publish("q_name")]);
    const [save, publishRow] = rows(renderPlan(plan, initialCard(plan)));
    expect(save?.querySelector(".qcms-acard__effects")).toBeNull();
    expect(save?.querySelector(".qcms-acard__what .qcms-help [role='tooltip']")?.textContent).toBe(
      t("agent.card.form.saveDraft.consequence"),
    );
    expect(publishRow?.querySelector(".qcms-acard__what .qcms-help")).toBeNull();
    expect(publishRow?.querySelector(".qcms-acard__effects")?.textContent).toBe(
      t("agent.card.question.publish.consequence"),
    );
  });
});

function create(questionId: string, label: string): AgentPlanStep {
  return {
    kind: "question.create",
    screen: "/questions",
    args: {
      slug: questionId.slice(2),
      definition: {
        questionId,
        type: "shortText",
        label: { en: label },
        required: true,
        validation: [{ rule: "maxLength", value: 80, message: { en: "Keep it under 80" } }],
      },
    },
    environment: "test",
    handOff: false,
    local: false,
    card: {
      titleKey: "agent.card.question.create.title",
      consequenceKeys: ["agent.card.question.create.consequence"],
    },
    resultAllowlist: ["questionId", "version"],
  };
}

describe("a create plan's new questions on the card", () => {
  const plan = proposal([
    create("q_first", "First name"),
    create("q_last", "Last name"),
    create("q_dob", "Date of birth"),
    SAVE_DRAFT,
  ]);

  it("are one row that counts and names them, leaving their limits to the review dialog", () => {
    const container = renderPlan(plan, initialCard(plan));
    const [run] = rows(container);
    expect(run?.getAttribute("data-run")).toBe("true");
    expect(run?.querySelector(".qcms-acard__what")?.textContent).toContain(
      t("agent.card.question.createMany.title", { count: 3 }),
    );
    expect(
      [...(run?.querySelectorAll(".qcms-acard__run > li") ?? [])].map((li) => li.textContent),
    ).toEqual(["First name", "Last name", "Date of birth"]);
    expect(container.textContent).not.toContain("Keep it under 80");
  });
});
