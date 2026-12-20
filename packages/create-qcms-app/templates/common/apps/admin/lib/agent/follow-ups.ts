import { PROD_ENVIRONMENT } from "../environment.ts";
import type { AgentPlanStep } from "../forms/assist-stream.ts";
import type { MessageKey } from "../i18n/en.ts";

/* What a person most often asks for next, read off what the plan just did rather than written
   by the model: each is sent as their own message, so it proposes a card like any other ask. */

const DRAFT_KINDS: readonly string[] = ["form.create", "form.saveDraft", "apply-draft"];
const PUBLISH_KINDS: readonly string[] = ["form.publish", "form.release"];

export function followUps(steps: readonly AgentPlanStep[]): readonly MessageKey[] {
  const ran = (kinds: readonly string[]): readonly AgentPlanStep[] =>
    steps.filter((step) => kinds.includes(step.kind));
  const next: MessageKey[] = [];
  if (ran(["form.startDraft"]).length > 0) return ["agent.followUp.makeChange"];
  const addedQuestions = ran(["question.create", "question.newVersion"]).length > 0;
  const savedDraft = ran(DRAFT_KINDS).length > 0;
  if (addedQuestions) next.push("agent.followUp.publishQuestions");
  if (savedDraft) {
    next.push(addedQuestions ? "agent.followUp.publishAllToTest" : "agent.followUp.publishToTest");
  }
  const published = ran(PUBLISH_KINDS);
  if (published.length > 0) {
    next.push("agent.followUp.testLink");
    if (published.every((step) => step.environment !== PROD_ENVIRONMENT)) {
      next.push("agent.followUp.publishToProduction");
    }
  }
  if (!savedDraft && published.length === 0 && ran(["question.publish"]).length > 0) {
    next.push("agent.followUp.publishToTest");
  }
  return next;
}
