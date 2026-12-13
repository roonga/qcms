/**
 * What a failed secure-link redemption is reported as. The portal forwards the API's own
 * verdict and says so when it has no verdict to forward: a link it could not check is
 * never called invalid.
 */
export type LinkErrorKind =
  "expired" | "consumed" | "revoked" | "invalid" | "closed" | "challenge" | "unavailable";

const KINDS: Readonly<Record<string, LinkErrorKind>> = {
  LINK_EXPIRED: "expired",
  LINK_CONSUMED: "consumed",
  LINK_REVOKED: "revoked",
  LINK_INVALID: "invalid",
  // A token presented under another environment's prefix is told nothing more than an
  // unreadable one is (Q16).
  LINK_WRONG_ENVIRONMENT: "invalid",
  FORM_CLOSED: "closed",
  NO_PUBLISHED_VERSION: "closed",
  CHALLENGE_REQUIRED: "challenge",
};

// A map, so a code naming something on the prototype reads as the unknown code it is.
const BY_CODE: ReadonlyMap<string, LinkErrorKind> = new Map(Object.entries(KINDS));

/**
 * `status` is absent when the call never reached the API, which is the same answer as a
 * 5xx: nothing about the link was decided. A 429 is the same again, because the limit is
 * counted before the token is read.
 */
export function linkErrorKind(code: string | undefined, status?: number): LinkErrorKind {
  const known = code === undefined ? undefined : BY_CODE.get(code);
  if (known !== undefined) return known;
  if (status === undefined || status >= 500 || status === 429 || status === 408) {
    return "unavailable";
  }
  return "invalid";
}
