import { authTwoFactor, type Executor } from "@roonga/qcms-db";
// eslint-disable-next-line no-restricted-imports -- the vendor's own cipher module, not Node's; the built-in fence matches its `crypto` segment
import { symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";

import { matchedStep, TOTP_DIGITS, TOTP_PERIOD_S, type SecretConfig } from "./totp.js";

/**
 * How long a replacement authenticator's secret waits beside the live one. It matches the
 * enrolment cookie's own life, so the screen and the row stop trusting the same secret at the
 * same moment, and an abandoned replacement cannot sit in the column indefinitely.
 */
export const PENDING_SECRET_TTL_MS = 15 * 60 * 1000;

/** RFC 4648, the alphabet an authenticator reads a setup key in. */
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/**
 * A 32-character secret. The vendor signs the stored string's own UTF-8 bytes, so the alphabet
 * decides only how a setup key reads:
 * `@better-auth/utils@0.5.1 dist/otp.mjs:61` <!-- expect: Strings are used as UTF-8 bytes. -->
 * 256 is 8 x 32, so folding a random byte into the alphabet is unbiased and needs no rejection
 * sampling, the same argument the recovery codes rest on.
 */
export function mintTotpSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => BASE32_ALPHABET[byte % BASE32_ALPHABET.length]).join("");
}

/** Unpadded base32, which is what the vendor puts in an otpauth URI. */
function base32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let encoded = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      encoded += BASE32_ALPHABET[(value >>> bits) & 31];
    }
  }
  if (bits > 0) encoded += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return encoded;
}

/**
 * The otpauth URI an authenticator reads, in the shape the vendor's own enable response carries,
 * so the enrolment screen cannot tell a replacement from a first enrolment:
 * `@better-auth/utils@0.5.1 dist/otp.mjs:49-57`
 * <!-- expect: secret: base32.encode(secret, { padding: false }) -->
 */
export function totpUriFor(input: {
  readonly issuer: string;
  readonly account: string;
  readonly secret: string;
}): string {
  const params = new URLSearchParams({
    secret: base32(new TextEncoder().encode(input.secret)),
    issuer: input.issuer,
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_S),
  });
  const label = `${encodeURIComponent(input.issuer)}:${encodeURIComponent(input.account)}`;
  return `otpauth://totp/${label}?${params.toString()}`;
}

/**
 * Hold `secret` beside the account's live factor, encrypted the way the live one is. Refused
 * unless there is a verified factor to replace. A second start overwrites the pending secret, so
 * an abandoned attempt never stands in the way of the next one.
 */
export async function holdPendingSecret(
  exec: Executor,
  secretConfig: SecretConfig,
  input: { readonly userId: string; readonly secret: string; readonly at: Date },
): Promise<boolean> {
  const held = await exec
    .update(authTwoFactor)
    .set({
      pendingSecret: await symmetricEncrypt({ key: secretConfig, data: input.secret }),
      pendingSecretAt: input.at,
    })
    .where(and(eq(authTwoFactor.userId, input.userId), eq(authTwoFactor.verified, true)))
    .returning({ id: authTwoFactor.id });
  return held.length > 0;
}

/**
 * Swap a replacement that `code` proves onto the live factor in one write, spending the code.
 * The stored pending value is matched in the `WHERE`, so a replay and a race find nothing to
 * do, and anything short of a match leaves every column alone. `now` is the injected clock,
 * which stamped `pendingSecretAt`; the code is judged against wall time, as the device is.
 */
export async function swapProvedSecret(
  exec: Executor,
  secretConfig: SecretConfig,
  input: { readonly userId: string; readonly code: string; readonly now: Date },
): Promise<boolean> {
  const [row] = await exec
    .select({ pending: authTwoFactor.pendingSecret, at: authTwoFactor.pendingSecretAt })
    .from(authTwoFactor)
    .where(eq(authTwoFactor.userId, input.userId))
    .limit(1);
  if (row?.pending === null || row?.pending === undefined) return false;
  if (row.at === null) return false;
  if (row.at.getTime() + PENDING_SECRET_TTL_MS <= input.now.getTime()) return false;

  const secret = await symmetricDecrypt({ key: secretConfig, data: row.pending });
  const step = await matchedStep(secret, input.code, new Date());
  if (step === undefined) return false;

  const swapped = await exec
    .update(authTwoFactor)
    .set({
      // The blob moves across already encrypted, so the secret is never re-wrapped.
      secret: row.pending,
      pendingSecret: null,
      pendingSecretAt: null,
      verified: true,
      lastTotpStep: step,
      // The lockout counted failures against the secret being retired. Unlike a park, this
      // runs only once a code from the new authenticator has been produced, so clearing it
      // cannot be used to shake off a lockout.
      failedVerificationCount: 0,
      lockedUntil: null,
    })
    .where(
      and(eq(authTwoFactor.userId, input.userId), eq(authTwoFactor.pendingSecret, row.pending)),
    )
    .returning({ id: authTwoFactor.id });
  return swapped.length > 0;
}
