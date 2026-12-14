import { authApiFetch } from "./api.ts";

/** Which act sent the link, as the API's own purpose column spells it. */
export type ClaimPurpose = "account-created" | "reactivated" | "reset";

/** Whether this claim sets a password or confirms the one the account kept. */
export type ClaimPasswordUse = "set" | "verify";

export interface ClaimContext {
  readonly purpose: ClaimPurpose;
  readonly passwordUse: ClaimPasswordUse;
}

const PURPOSES: readonly string[] = ["account-created", "reactivated", "reset"];

function parse(body: unknown): ClaimContext | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const { purpose, passwordUse } = body as { purpose?: unknown; passwordUse?: unknown };
  if (typeof purpose !== "string" || !PURPOSES.includes(purpose)) return undefined;
  if (passwordUse !== "set" && passwordUse !== "verify") return undefined;
  return { purpose: purpose as ClaimPurpose, passwordUse };
}

/**
 * What the claim screen asks for, read without spending the link. `undefined` means the
 * API would refuse this token, so the screen says so rather than offering a form.
 */
export async function readClaimContext(
  requestHeaders: Headers,
  token: string,
): Promise<ClaimContext | undefined> {
  const response = await authApiFetch("/claim/context", {
    method: "POST",
    body: { token },
    from: requestHeaders,
  });
  if (!response.ok) return undefined;
  return parse(await response.json().catch(() => undefined));
}
