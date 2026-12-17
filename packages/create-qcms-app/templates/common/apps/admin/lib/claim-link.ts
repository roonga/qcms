/** Which act sent the link, as the API's own purpose column spells it. */
export type ClaimPurpose = "account-created" | "reactivated" | "reset";

/** Whether this claim sets a password or confirms the one the account kept. */
export type ClaimPasswordUse = "set" | "verify";

export interface ClaimHint {
  readonly purpose: ClaimPurpose;
  readonly passwordUse: ClaimPasswordUse;
}

const PURPOSES: readonly string[] = ["account-created", "reactivated", "reset"];

/**
 * What the emailed link says the screen should draw, read without asking any server. A hint
 * that does not parse reads the same as a link minted before the hint existed: the screen
 * draws the form asking for a new password, and the API decides from its own record.
 */
export function claimHintFrom(
  purpose: string | undefined,
  use: string | undefined,
): ClaimHint | undefined {
  if (purpose === undefined || use === undefined) return undefined;
  if (!PURPOSES.includes(purpose)) return undefined;
  if (use !== "set" && use !== "verify") return undefined;
  // Only a reset can confirm a password the account kept: every other purpose sets one.
  // A pair no link could carry is a tampered one, and reads as a link carrying none.
  if (use === "verify" && purpose !== "reset") return undefined;
  return { purpose: purpose as ClaimPurpose, passwordUse: use };
}
