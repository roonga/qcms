import type { MessageKey } from "./i18n/en.ts";
import type { ClaimContext } from "./server/claim-context.ts";

export interface ClaimScreenCopy {
  readonly title: MessageKey;
  readonly intro: MessageKey;
}

/**
 * One screen, four states. A reset splits on what it took: where the account kept its
 * password the claim confirms that password, and where it did not the claim sets one.
 */
export function claimScreenCopy(context: ClaimContext): ClaimScreenCopy {
  if (context.purpose === "reactivated") {
    return { title: "claim.reactivatedTitle", intro: "claim.reactivatedIntro" };
  }
  if (context.purpose === "reset") {
    return context.passwordUse === "verify"
      ? { title: "claim.factorTitle", intro: "claim.factorIntro" }
      : { title: "claim.resetTitle", intro: "claim.resetIntro" };
  }
  return { title: "claim.title", intro: "claim.intro" };
}
