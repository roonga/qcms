/** The no-JS form's button label, posted beside the answers (ADR-28). */
export const STEP_INTENT_FIELD = "__qintent";

export type StepIntent = "continue" | "submit";

/** Only an explicit Submit submits, so a post with no intent can never end the session. */
export function readStepIntent(raw: string | undefined): StepIntent {
  return raw === "submit" ? "submit" : "continue";
}
