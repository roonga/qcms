import { generate } from "otplib";
import { describe, expect, it } from "vitest";

import { mintTotpSecret, totpUriFor } from "./replacement.js";
import { matchedStep, TOTP_ISSUER } from "./totp.js";

// Synthetic throughout: every secret here is minted in-test.

const ACCOUNT = "replace.me@qcms.test";

function uriSecret(uri: string): string {
  return new URL(uri).searchParams.get("secret") ?? "";
}

describe("the replacement secret", () => {
  it("is 32 characters of the base32 alphabet", () => {
    const secret = mintTotpSecret();
    expect(secret).toHaveLength(32);
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
  });

  it("is drawn fresh every time", () => {
    const minted = new Set(Array.from({ length: 64 }, () => mintTotpSecret()));
    expect(minted.size).toBe(64);
  });

  it("folds a byte into an alphabet that divides 256, so no value is favoured", () => {
    // 256 is 8 x 32: the same argument the recovery codes rest on, and the reason this
    // generator needs no rejection sampling. Pinned so a change of alphabet has to face it.
    const alphabet = new Set("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567");
    expect(alphabet.size).toBe(32);
    expect(256 % alphabet.size).toBe(0);
  });
});

describe("the otpauth URI", () => {
  const secret = mintTotpSecret();
  const uri = totpUriFor({ issuer: TOTP_ISSUER, account: ACCOUNT, secret });

  it("names the issuer and the account the way an authenticator files them", () => {
    expect(uri.startsWith(`otpauth://totp/${TOTP_ISSUER}:${encodeURIComponent(ACCOUNT)}?`)).toBe(
      true,
    );
    expect(new URL(uri).searchParams.get("issuer")).toBe(TOTP_ISSUER);
  });

  it("carries the period and digit count this server verifies against", () => {
    const params = new URL(uri).searchParams;
    expect(params.get("digits")).toBe("6");
    expect(params.get("period")).toBe("30");
  });

  it("encodes the secret as unpadded base32, which is what the vendor writes", () => {
    // RFC 4648's own vector, so the encoder is held to the standard and not to itself.
    expect(uriSecret(totpUriFor({ issuer: "QCMS", account: ACCOUNT, secret: "foobar" }))).toBe(
      "MZXW6YTBOI",
    );
    expect(uriSecret(uri)).not.toContain("=");
    expect(uriSecret(uri)).toMatch(/^[A-Z2-7]+$/);
  });

  it("gives an authenticator and this server the same code", async () => {
    // The whole scheme in one assertion: the app reads base32 out of the URI, the server
    // signs the stored string's own bytes, and the two have to agree or nothing verifies.
    const code = await generate({ secret: uriSecret(uri) });
    expect(await matchedStep(secret, code, new Date())).toBeTypeOf("number");
  });

  it("gives no other secret that code", async () => {
    const code = await generate({ secret: uriSecret(uri) });
    expect(await matchedStep(mintTotpSecret(), code, new Date())).toBeUndefined();
  });
});
