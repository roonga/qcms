import type { ClaimHint } from "./claim-link.ts";
import type { MessageKey } from "./i18n/index.ts";

export interface ClaimScreenCopy {
  readonly title: MessageKey;
  readonly intro: MessageKey;
}

/**
 * One screen, four states. A reset splits on what it took: where the account kept its
 * password the claim confirms that password, and where it did not the claim sets one. A
 * link carrying no hint reads as the creation copy, which is what every link read as
 * before the hint existed.
 */
export function claimScreenCopy(hint: ClaimHint | undefined): ClaimScreenCopy {
  if (hint === undefined) return { title: "claim.title", intro: "claim.intro" };
  if (hint.purpose === "reactivated") {
    return { title: "claim.reactivatedTitle", intro: "claim.reactivatedIntro" };
  }
  if (hint.purpose === "reset") {
    return hint.passwordUse === "verify"
      ? { title: "claim.factorTitle", intro: "claim.factorIntro" }
      : { title: "claim.resetTitle", intro: "claim.resetIntro" };
  }
  return { title: "claim.title", intro: "claim.intro" };
}
