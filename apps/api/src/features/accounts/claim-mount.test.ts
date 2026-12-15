import { describe, expect, it } from "vitest";

import { appGroups } from "../../registrars.js";
import { ALLOWED_AUTH_ENDPOINTS, registerAdminAuthProxy } from "../auth/route.js";
import { hintAgrees, parseClaimHint, passwordUseFor } from "./claim-hint.js";
import { registerAccountClaim } from "./claim-route.js";
import { claimPathFor, CLAIM_PATH } from "./tokens.js";

describe("where the claim is mounted", () => {
  const auth = appGroups.auth ?? [];

  it("sits before the better-auth proxy, which answers 404 to every path it does not allowlist", () => {
    const claim = auth.indexOf(registerAccountClaim);
    const proxy = auth.indexOf(registerAdminAuthProxy);
    expect(claim).toBeGreaterThanOrEqual(0);
    expect(proxy).toBeGreaterThanOrEqual(0);
    expect(claim).toBeLessThan(proxy);
  });

  it("is the only route on the claim's path: nothing reads a link without spending it", () => {
    const paths = auth.map((registrar) => registrar.name);
    expect(paths.filter((name) => name.includes("Claim"))).toEqual(["registerAccountClaim"]);
  });

  it("is not a better-auth endpoint, so the allowlist neither admits nor needs it", () => {
    expect(ALLOWED_AUTH_ENDPOINTS).not.toContain(`POST ${CLAIM_PATH}`);
  });

  it("is outside the admin group, because it issues the session that group's gate reads", () => {
    expect(appGroups.admin ?? []).not.toContain(registerAccountClaim);
  });
});

describe("the hint the link carries", () => {
  const stored = { purpose: "reset", passwordUse: "verify" } as const;

  it("is in the link's own query, so the screen asks no server before the submit", () => {
    expect(claimPathFor("abc", { purpose: "reset", passwordUse: "verify" })).toBe(
      "/claim?token=abc&purpose=reset&use=verify",
    );
  });

  it("is left out of a link that has none, which is every link minted before it", () => {
    expect(claimPathFor("abc")).toBe("/claim?token=abc");
    expect(parseClaimHint(undefined, undefined)).toBe(undefined);
    expect(parseClaimHint("reset", undefined)).toBe(undefined);
    expect(parseClaimHint("reset", "sideways")).toBe(undefined);
  });

  // "verify" says the account kept its password, which only a reset ever says, so the
  // pair describes no link this deployment mints and is read as a tampered one.
  it.each(["account-created", "reactivated"])(
    "refuses %s carrying verify, which no link could have carried",
    (purpose) => {
      expect(parseClaimHint(purpose, "verify")).toBe(undefined);
    },
  );

  it("keeps the pairs a link does carry", () => {
    expect(parseClaimHint("reset", "verify")).toEqual({
      purpose: "reset",
      passwordUse: "verify",
    });
    expect(parseClaimHint("reactivated", "set")).toEqual({
      purpose: "reactivated",
      passwordUse: "set",
    });
  });

  it("agrees with the record it was minted from", () => {
    expect(hintAgrees(parseClaimHint("reset", "verify"), stored)).toBe(true);
  });

  it("refuses a tampered purpose and a tampered use", () => {
    // The two are refused by different gates. A pair that cannot exist does not parse,
    // and the route refuses a hint that was given and did not parse, before any
    // comparison: left to `hintAgrees` it would read as a link carrying no hint at all.
    expect(parseClaimHint("account-created", "verify")).toBe(undefined);
    expect(hintAgrees(parseClaimHint("reset", "set"), stored)).toBe(false);
  });

  it("refuses a hint swapped in from another live link", () => {
    const other = { purpose: "account-created", passwordUse: "set" } as const;
    expect(hintAgrees(parseClaimHint(other.purpose, other.passwordUse), stored)).toBe(false);
  });

  it("admits a legacy link, which carries nothing to disagree with", () => {
    expect(hintAgrees(undefined, stored)).toBe(true);
  });
});

describe("what a link's purpose does with the password", () => {
  const fresh = { holdsPassword: false, wasReset: false };

  it("never sets a password over one a reset kept, whatever the link", () => {
    expect(passwordUseFor("reset", { holdsPassword: true, wasReset: true })).toBe("verify");
    expect(passwordUseFor("account-created", { holdsPassword: true, wasReset: true })).toBe(
      undefined,
    );
  });

  it("sets one through a creation, a reactivation or a password reset link", () => {
    expect(passwordUseFor("account-created", fresh)).toBe("set");
    expect(passwordUseFor("reactivated", { holdsPassword: false, wasReset: true })).toBe("set");
    expect(passwordUseFor("reset", { holdsPassword: false, wasReset: true })).toBe("set");
  });

  it("refuses a purpose it does not know", () => {
    expect(passwordUseFor("bootstrap", fresh)).toBe(undefined);
    expect(passwordUseFor("", { holdsPassword: true, wasReset: true })).toBe(undefined);
  });
});
