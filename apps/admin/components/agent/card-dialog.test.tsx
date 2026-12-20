import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { AgentPlanStep, AgentProposal } from "@/lib/forms/assist-stream";
import {
  cancelCard,
  initialCard,
  settleStep,
  startRun,
  type AgentCardView,
} from "@/lib/agent/plan-state";
import { t } from "@/lib/i18n/en";

import { ActionCard } from "./action-card";

/* The dialog and the panel show one card: the operator decides in whichever they opened, and the
   outcome is reported once rather than in both. */

const PROPOSED_AT = "2026-07-20T00:00:00.000Z";
const EXPIRES_AT = "2026-07-20T00:10:00.000Z";

function step(overrides: Partial<AgentPlanStep> = {}): AgentPlanStep {
  return {
    kind: "link.mint",
    screen: "/operations/forms/[formId]/links",
    args: { formId: "frm_quote", count: 2, expiresAt: "2026-11-30T00:00:00.000Z", oneTime: true },
    environment: "test",
    handOff: false,
    local: false,
    card: {
      titleKey: "agent.card.link.mint.title",
      consequenceKeys: ["agent.card.link.mint.consequence"],
    },
    resultAllowlist: ["count"],
    ...overrides,
  };
}

const SAVE_DRAFT = step({
  kind: "form.saveDraft",
  screen: "/forms/[formId]",
  args: { formId: "frm_quote", definition: { defaultLocale: "en", steps: [], rules: [] } },
  card: {
    titleKey: "agent.card.form.saveDraft.title",
    consequenceKeys: ["agent.card.form.saveDraft.consequence"],
    hideEnvironment: true,
  },
  resultAllowlist: ["formId"],
});

function proposal(steps: readonly AgentPlanStep[]): AgentProposal {
  return {
    proposalId: "prp_dialog",
    token: "tok",
    steps,
    proposedAt: PROPOSED_AT,
    expiresAt: EXPIRES_AT,
    formId: "frm_quote",
    currentEnvironment: "test",
  };
}

function open(steps: readonly AgentPlanStep[], card?: AgentCardView) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const view = card ?? initialCard(proposal(steps));
  render(
    <ActionCard
      proposal={proposal(steps)}
      card={view}
      onConfirm={onConfirm}
      onCancel={onCancel}
      onStop={vi.fn()}
      remainingMs={9 * 60_000}
    />,
  );
  fireEvent.click(screen.getByTestId("qcms-acard-open"));
  return { onConfirm, onCancel };
}

describe("the card's dialog", () => {
  it("titles a single-step dialog with the step, and does not repeat it inside", () => {
    open([step()]);
    const dialog = screen.getByTestId("qcms-acard-dialog");
    const titles = screen.getAllByText(/Create 2 test links/);
    // One in the dialog's own title, and none repeated on the step row below it.
    expect(dialog.querySelectorAll(".qcms-acard__what")).toHaveLength(0);
    expect(titles.length).toBeGreaterThan(0);
  });

  it("offers Confirm straight away for a single step", () => {
    const { onConfirm } = open([step()]);
    const dialog = screen.getByTestId("qcms-acard-dialog");
    const confirm = [...dialog.querySelectorAll("button")].find(
      (button) => button.textContent === "Confirm",
    );
    expect(confirm).toBeDefined();
    fireEvent.click(confirm as HTMLButtonElement);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("walks a plan page by page and offers Confirm on the review page alone", () => {
    open([step(), SAVE_DRAFT]);
    const dialog = screen.getByTestId("qcms-acard-dialog");
    const buttons = () => [...dialog.querySelectorAll("button")].map((b) => b.textContent);
    expect(dialog.querySelector('[data-page="1"]')).not.toBeNull();
    expect(buttons()).not.toContain("Confirm all 2 steps");

    fireEvent.click(screen.getAllByText("Next")[0] as HTMLElement);
    expect(dialog.querySelector('[data-page="2"]')).not.toBeNull();
    expect(buttons()).not.toContain("Confirm all 2 steps");

    fireEvent.click(screen.getAllByText("Next")[0] as HTMLElement);
    expect(dialog.querySelector('[data-page="review"]')).not.toBeNull();
    expect(buttons()).toContain("Confirm all 2 steps");
  });

  it("lists every step on the review page, numbered", () => {
    open([step(), SAVE_DRAFT]);
    fireEvent.click(screen.getAllByText("Next")[0] as HTMLElement);
    fireEvent.click(screen.getAllByText("Next")[0] as HTMLElement);
    const review = screen
      .getByTestId("qcms-acard-dialog")
      .querySelector('[data-page="review"]') as HTMLElement;
    expect(review.querySelectorAll(".qcms-acard__step")).toHaveLength(2);
    expect(review.textContent).toContain("1. ");
    expect(review.textContent).toContain("2. ");
  });

  it("shows no environment line for a step whose act is in no environment", () => {
    open([SAVE_DRAFT]);
    const dialog = screen.getByTestId("qcms-acard-dialog");
    expect(dialog.textContent).not.toContain("Environment");
    expect(dialog.querySelector(".qcms-envchip")).toBeNull();
  });

  // Escape closes the dialog the operator opened; the card is still waiting behind it, so
  // dismissing a view never withdraws the proposal.
  it("keeps the card waiting when the dialog is dismissed", () => {
    const { onCancel } = open([step()]);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();
    const confirm = screen
      .getAllByRole("button")
      .find((button) => button.textContent === "Confirm");
    expect(confirm).toBeDefined();
  });

  it("shares the card's state, so a settled run reports in the dialog and not twice", () => {
    const steps = [step()];
    const settled = settleStep(
      startRun(initialCard(proposal(steps))),
      0,
      steps[0] as AgentPlanStep,
      { outcome: "failed", message: "the route refused it" },
      PROPOSED_AT,
    );
    open(steps, settled);
    // One result line: the panel behind the dialog does not report it a second time.
    expect(screen.getAllByText(/0 of 1 ran/)).toHaveLength(1);
    expect(screen.getByTestId("qcms-acard-dialog").textContent).toContain("the route refused it");
  });

  it("reports the server's own refusal detail on a failed step", () => {
    const steps = [step({ kind: "question.create", screen: "/questions" })];
    const settled = settleStep(
      startRun(initialCard(proposal(steps))),
      0,
      steps[0] as AgentPlanStep,
      {
        outcome: "failed",
        message: "refused",
        issues: [
          {
            code: "PATTERN_NOT_BROWSER_SAFE",
            message: "the v flag rejects it",
            path: "constraints.pattern",
          },
        ],
      },
      PROPOSED_AT,
    );
    open(steps, settled);
    const issues = screen.getAllByTestId("qcms-acard-step-issues")[0] as HTMLElement;
    expect(issues.textContent).toContain("constraints.pattern");
    expect(issues.textContent).toContain("the v flag rejects it");
  });
});

/* The panel card is the summary; the dialog is the record of exactly what Confirm sends. */
describe("the dialog as the full record of a plan", () => {
  const PATTERN = "^[A-Z]{2}[0-9]{6}$";

  const CREATE_QUESTION = step({
    kind: "question.create",
    screen: "/questions",
    args: {
      slug: "policy-number",
      workspaceId: "wsp_claims",
      definition: {
        questionId: "q_policy_number",
        type: "shortText",
        label: { en: "Policy number" },
        required: true,
        constraints: { minLength: 8, maxLength: 8, pattern: PATTERN },
        messages: {
          minLength: { en: "A policy number has 8 characters." },
          maxLength: { en: "A policy number has only 8 characters." },
          pattern: { en: "Two letters, then six digits." },
        },
      },
    },
    card: {
      titleKey: "agent.card.question.create.title",
      consequenceKeys: ["agent.card.question.create.consequence"],
      hideEnvironment: true,
    },
    resultAllowlist: ["questionId"],
  });

  const DRAFT_DEFINITION = {
    defaultLocale: "en",
    title: { en: "Quote" },
    steps: [{ stepId: "stp_about", title: { en: "About you" }, items: [] }],
    rules: [],
  };

  const SAVE_FULL_DRAFT = step({
    ...SAVE_DRAFT,
    args: { formId: "frm_quote", workspaceId: "wsp_claims", definition: DRAFT_DEFINITION },
  });

  const NEW_QUESTION = { questionId: "q_name", type: "shortText", label: { en: "Full name" } };

  const APPLY_DRAFT = step({
    kind: "apply-draft",
    screen: "/forms/[formId]",
    args: { formId: "frm_quote" },
    local: true,
    draft: {
      definition: DRAFT_DEFINITION,
      newQuestions: [NEW_QUESTION],
      issues: [],
      warnings: [],
      acceptToken: "acc.tok",
    },
    card: {
      titleKey: "agent.card.apply-draft.title",
      consequenceKeys: ["agent.card.apply-draft.consequence"],
      hideEnvironment: true,
    },
    resultAllowlist: ["changes"],
  });

  const NAMES = new Map([["frm_quote", "Vehicle quote"]]);

  function plan(steps: readonly AgentPlanStep[]): AgentProposal {
    return { ...proposal(steps), workspaces: [{ workspaceId: "wsp_claims", name: "Claims" }] };
  }

  function panelCard(
    steps: readonly AgentPlanStep[],
    settle: (card: AgentCardView) => AgentCardView = (card) => card,
  ): HTMLElement {
    return render(
      <ActionCard
        proposal={plan(steps)}
        card={settle(initialCard(plan(steps)))}
        names={NAMES}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
        onStop={vi.fn()}
        remainingMs={9 * 60_000}
      />,
    ).container;
  }

  function dialogOf(
    steps: readonly AgentPlanStep[],
    settle?: (card: AgentCardView) => AgentCardView,
  ): HTMLElement {
    panelCard(steps, settle);
    fireEvent.click(screen.getByTestId("qcms-acard-open"));
    return screen.getByTestId("qcms-acard-dialog");
  }

  function effects(scope: HTMLElement): readonly string[] {
    return [...scope.querySelectorAll(".qcms-acard__effects > li")].map(
      (line) => line.textContent ?? "",
    );
  }

  function exact(scope: HTMLElement): unknown {
    const block = scope.querySelector("[data-testid='qcms-acard-exact']");
    expect(block?.querySelector("h3")?.textContent).toBe(t("agent.card.exact"));
    return JSON.parse(block?.querySelector("pre")?.textContent ?? "null");
  }

  it("keeps the panel card to a summary of a question", () => {
    const card = panelCard([CREATE_QUESTION, SAVE_FULL_DRAFT]);
    expect(card.textContent).toContain(t("forms.assist.definition.patternSet"));
    expect(card.textContent).not.toContain(PATTERN);
    expect(card.textContent).not.toContain("A policy number has 8 characters.");
    expect(card.textContent).not.toContain("A policy number has only 8 characters.");
    expect(card.textContent).toContain("Two letters, then six digits.");
    expect(card.textContent).not.toContain("q_policy_number");
    expect(card.textContent).not.toContain("wsp_claims");
    expect(effects(card)).toEqual([]);
  });

  it("never prints the exact draft on the panel card, whatever the plan", () => {
    for (const steps of [[SAVE_FULL_DRAFT], [APPLY_DRAFT], [CREATE_QUESTION, SAVE_FULL_DRAFT]]) {
      const card = panelCard(steps);
      expect(card.querySelector("[data-testid='qcms-acard-exact']")).toBeNull();
      expect(card.querySelector("pre")).toBeNull();
      cleanup();
    }
  });

  it("shows a question's format as the regular expression itself on its step page", () => {
    const page = dialogOf([CREATE_QUESTION, SAVE_FULL_DRAFT]);
    expect(page.querySelector('[data-page="1"]')).not.toBeNull();
    const definition = page.querySelector("[data-testid='qcms-acard-definition']");
    expect(definition?.textContent).toContain(
      `${t("forms.assist.definition.field.pattern")} ${PATTERN}`,
    );
    expect(definition?.textContent).not.toContain(t("forms.assist.definition.patternSet"));
  });

  it("leaves no validation message out of the step page", () => {
    const page = dialogOf([CREATE_QUESTION, SAVE_FULL_DRAFT]);
    for (const message of [
      "A policy number has 8 characters.",
      "A policy number has only 8 characters.",
      "Two letters, then six digits.",
    ]) {
      expect(page.textContent, message).toContain(message);
    }
  });

  it("shows every id on the step page: the question's own and the workspace's", () => {
    const page = dialogOf([CREATE_QUESTION, SAVE_FULL_DRAFT]);
    const ids = [...page.querySelectorAll(".qcms-acard__ids code")].map((code) => code.textContent);
    expect(ids).toContain("wsp_claims");
    expect(ids).toContain("policy-number");
    expect(ids).toContain("q_policy_number");
    expect(page.querySelector("[data-testid='qcms-acard-definition-ids']")?.textContent).toContain(
      `${t("forms.assist.definition.questionId")} q_policy_number`,
    );
  });

  it("lists a subject the title already names, with its id, on the step page", () => {
    const page = dialogOf([SAVE_FULL_DRAFT, CREATE_QUESTION]);
    expect(page.querySelector(".qcms-acard__what")?.textContent).toContain("Vehicle quote");
    expect(page.querySelector(".qcms-acard__args")?.textContent).toContain(
      `${t("agent.card.arg.formId")} Vehicle quote`,
    );
    const ids = [...page.querySelectorAll("[data-testid='qcms-acard-ids'] code")].map(
      (code) => code.textContent,
    );
    expect(ids).toEqual(["frm_quote", "wsp_claims"]);
  });

  it("writes what a safe step does as a line on its step page, not only as help", () => {
    const page = dialogOf([CREATE_QUESTION, SAVE_FULL_DRAFT]);
    expect(effects(page)).toEqual([t("agent.card.question.create.consequence")]);
    fireEvent.click(screen.getAllByText("Next")[0] as HTMLElement);
    expect(effects(page)).toEqual([t("agent.card.form.saveDraft.consequence")]);
  });

  it("prints the whole definition a draft step sends, as it is sent", () => {
    const page = dialogOf([SAVE_FULL_DRAFT, CREATE_QUESTION]);
    expect(exact(page)).toEqual(DRAFT_DEFINITION);
  });

  it("prints the questions a draft adds beside the definition that uses them", () => {
    const page = dialogOf([APPLY_DRAFT, CREATE_QUESTION]);
    expect(exact(page)).toEqual({ definition: DRAFT_DEFINITION, newQuestions: [NEW_QUESTION] });
  });

  it("prints the definition a question step sends, as it is sent, on its step page", () => {
    const page = dialogOf([CREATE_QUESTION, SAVE_FULL_DRAFT]);
    expect(page.querySelector('[data-page="1"]')).not.toBeNull();
    expect(exact(page)).toEqual(CREATE_QUESTION.args["definition"]);
  });

  it("shows every step in full on the review page once the plan has settled", () => {
    const page = dialogOf([CREATE_QUESTION, SAVE_FULL_DRAFT], (card) =>
      cancelCard(card, "2026-07-20T00:05:00.000Z"),
    );
    const review = page.querySelector('[data-page="review"]') as HTMLElement;
    expect(review.querySelectorAll("[data-testid='qcms-acard-exact']")).toHaveLength(2);
    expect(review.textContent).toContain(PATTERN);
    expect(review.textContent).toContain("wsp_claims");
    expect(review.textContent).toContain("A policy number has 8 characters.");
  });

  it("is the full record on the one page a single-step plan has", () => {
    const page = dialogOf([SAVE_FULL_DRAFT]);
    expect(page.querySelector('[data-page="review"]')).not.toBeNull();
    expect(exact(page)).toEqual(DRAFT_DEFINITION);
    expect(effects(page)).toEqual([t("agent.card.form.saveDraft.consequence")]);
    expect(
      [...page.querySelectorAll("[data-testid='qcms-acard-ids'] code")].map(
        (code) => code.textContent,
      ),
    ).toEqual(["frm_quote", "wsp_claims"]);
  });

  it("keeps a plan's review page to the summary its step pages have already spelled out", () => {
    const page = dialogOf([CREATE_QUESTION, SAVE_FULL_DRAFT]);
    fireEvent.click(screen.getAllByText("Next")[0] as HTMLElement);
    fireEvent.click(screen.getAllByText("Next")[0] as HTMLElement);
    const review = page.querySelector('[data-page="review"]') as HTMLElement;
    expect(review.querySelectorAll(".qcms-acard__step")).toHaveLength(2);
    expect(review.querySelector("[data-testid='qcms-acard-exact']")).toBeNull();
    expect(review.textContent).not.toContain(PATTERN);
    expect(review.textContent).not.toContain("wsp_claims");
    expect(effects(review)).toEqual([]);
  });
});
