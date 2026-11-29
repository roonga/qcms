/**
 * The token a builder turn's held proposal carries. It binds the user, the form, the hold and,
 * per step, the kind, the argument digest and the placement digest. It authorises nothing: the
 * routes that read it either preview the held steps or mint an ordinary card for them.
 */

import { z } from "zod";

import { base64url, canonicalJson, fromBase64url, purposeKey } from "./proposal-token.js";

export const HOLD_TOKEN_VERSION = 1;

export const HOLD_TOKEN_PURPOSE = "agent-hold";

export const HOLD_KEY_INFO = "qcms/agent-hold/v1";

export const HOLD_MAX_STEPS = 25;

export const HoldId = z.string().regex(/^hld_[a-z0-9]{8,48}$/u);
const Digest = z.string().regex(/^[A-Za-z0-9_-]{43}$/u);
const Instant = z.number().int().nonnegative();

const StepBinding = z.strictObject({
  kind: z.string().min(1).max(100),
  args: Digest,
  place: Digest,
});

const Payload = z.strictObject({
  v: z.literal(HOLD_TOKEN_VERSION),
  purpose: z.literal(HOLD_TOKEN_PURPOSE),
  sub: z.string().min(1).max(200),
  formId: z.string().min(1).max(200),
  hid: HoldId,
  /** The admin session the hold was made in; another session of the same user does not read it. */
  sid: z.string().min(1).max(200).optional(),
  steps: z.array(StepBinding).min(1).max(HOLD_MAX_STEPS),
  iat: Instant,
  exp: Instant,
});

export type HoldStepBinding = z.infer<typeof StepBinding>;
export type HoldTokenPayload = z.infer<typeof Payload>;

export const HOLD_REFUSAL_CODES = [
  "AGENT_HOLD_DISABLED",
  "AGENT_HOLD_MALFORMED",
  "AGENT_HOLD_SIGNATURE",
  "AGENT_HOLD_EXPIRED",
  "AGENT_HOLD_SUBJECT",
  "AGENT_HOLD_FORM",
  "AGENT_HOLD_MISMATCH",
] as const;

export type HoldRefusalCode = (typeof HOLD_REFUSAL_CODES)[number];

export type HoldTokenResult =
  | { readonly ok: true; readonly payload: HoldTokenPayload }
  | { readonly ok: false; readonly code: HoldRefusalCode };

const encoder = new TextEncoder();

function signingKey(appKey: string): Promise<CryptoKey> {
  return purposeKey(appKey, HOLD_KEY_INFO);
}

export function newHoldId(): string {
  return `hld_${crypto.randomUUID().replaceAll("-", "")}`;
}

export async function signHoldToken(
  appKey: string,
  args: {
    readonly sub: string;
    readonly formId: string;
    readonly hid: string;
    readonly sid?: string | undefined;
    readonly steps: readonly HoldStepBinding[];
    readonly issuedAt: Date;
    /** At most the admin session's absolute lifetime; the session id binds it to that session alone. */
    readonly ttlMs: number;
  },
): Promise<string> {
  const iat = args.issuedAt.getTime();
  const payload = Payload.parse({
    v: HOLD_TOKEN_VERSION,
    purpose: HOLD_TOKEN_PURPOSE,
    sub: args.sub,
    formId: args.formId,
    hid: args.hid,
    ...(args.sid === undefined ? {} : { sid: args.sid }),
    steps: args.steps,
    iat,
    exp: iat + args.ttlMs,
  });
  const body = base64url(encoder.encode(canonicalJson(payload)));
  const mac = await crypto.subtle.sign("HMAC", await signingKey(appKey), encoder.encode(body));
  return `${body}.${base64url(new Uint8Array(mac))}`;
}

/** Signature, shape and expiry. The user, the form and the steps are the held proposal's check. */
export async function verifyHoldToken(
  appKey: string,
  token: string,
  now: Date,
): Promise<HoldTokenResult> {
  const separator = token.indexOf(".");
  if (separator <= 0 || separator === token.length - 1) {
    return { ok: false, code: "AGENT_HOLD_MALFORMED" };
  }
  const body = token.slice(0, separator);
  let mac: Uint8Array<ArrayBuffer>;
  let json: string;
  try {
    mac = fromBase64url(token.slice(separator + 1));
    json = new TextDecoder().decode(fromBase64url(body));
  } catch {
    return { ok: false, code: "AGENT_HOLD_MALFORMED" };
  }
  if (!(await crypto.subtle.verify("HMAC", await signingKey(appKey), mac, encoder.encode(body)))) {
    return { ok: false, code: "AGENT_HOLD_SIGNATURE" };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { ok: false, code: "AGENT_HOLD_MALFORMED" };
  }
  const parsed = Payload.safeParse(raw);
  if (!parsed.success) return { ok: false, code: "AGENT_HOLD_MALFORMED" };
  if (now.getTime() > parsed.data.exp) return { ok: false, code: "AGENT_HOLD_EXPIRED" };
  return { ok: true, payload: parsed.data };
}
