/**
 * A reset link that kept the password only signs in with it, and a creation link sets nothing
 * on an account that was ever reset or reactivated, so no link replaces a kept password.
 */
export type PasswordUse = "set" | "verify";

export function passwordUseFor(
  purpose: string,
  account: { readonly holdsPassword: boolean; readonly wasReset: boolean },
): PasswordUse | undefined {
  if (purpose === "account-created") return account.wasReset ? undefined : "set";
  if (purpose === "reactivated") return "set";
  if (purpose === "reset") return account.holdsPassword ? "verify" : "set";
  return undefined;
}

/**
 * What the emailed link tells the screen to draw before any server has seen the token. It is
 * a display hint and never a decision: the claim reads the purpose from its own stored record
 * and refuses a link whose carried hint disagrees, so a tampered hint draws a form that cannot
 * be submitted rather than one that acts.
 */
export interface ClaimDisplayHint {
  readonly purpose: string;
  readonly passwordUse: PasswordUse;
}

/** Links minted before the hint existed carry none, and are read from the stored record alone. */
export function parseClaimHint(
  purpose: string | undefined,
  passwordUse: string | undefined,
): ClaimDisplayHint | undefined {
  if (purpose === undefined || passwordUse === undefined) return undefined;
  if (passwordUse !== "set" && passwordUse !== "verify") return undefined;
  // `passwordUseFor` yields "verify" for a reset alone, so any other purpose carrying it
  // is a pair this deployment never minted: a half-given hint by another name.
  if (passwordUse === "verify" && purpose !== "reset") return undefined;
  return { purpose, passwordUse };
}

/**
 * A carried hint has to match what the stored record says, or the link is refused. A link with
 * no hint is a legacy one and agrees with whatever the record says.
 */
export function hintAgrees(
  carried: ClaimDisplayHint | undefined,
  stored: ClaimDisplayHint,
): boolean {
  if (carried === undefined) return true;
  return carried.purpose === stored.purpose && carried.passwordUse === stored.passwordUse;
}
