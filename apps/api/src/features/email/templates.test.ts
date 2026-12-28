import { describe, expect, it } from "vitest";

import {
  adminLink,
  EMAIL_CATALOG,
  signInLinkMessage,
  type SignInLinkPurpose,
} from "./templates.js";

const PURPOSES: readonly SignInLinkPurpose[] = ["account-created", "reactivated", "reset"];
const ADDRESS = "someone@example.test";
const LINK = "https://admin.example.test/claim?token=abc&next=%2Fforms";

const CONTRACTION = new RegExp(
  [
    /\wn['’]t\b/u.source,
    /\w['’](?:re|ve|ll|m|d)\b/u.source,
    /\b(?:it|that|there|here|what|who|where|how|when|why|he|she|let)['’]s\b/u.source,
  ].join("|"),
  "iu",
);

describe("sign-in link templates", () => {
  it.each(PURPOSES)("%s carries the link in both parts and states the expiry", (purpose) => {
    const message = signInLinkMessage(ADDRESS, purpose, LINK);
    expect(message.to).toBe(ADDRESS);
    expect(message.subject.length).toBeGreaterThan(0);
    expect(message.text).toContain(LINK);
    expect(message.text).toContain("expires in 72 hours");
    expect(message.html).toContain(
      'href="https://admin.example.test/claim?token=abc&amp;next=%2Fforms"',
    );
  });

  it.each(PURPOSES)("%s is written without contractions", (purpose) => {
    const { subject, text, html } = signInLinkMessage(ADDRESS, purpose, LINK);
    expect(`${subject}\n${text}\n${html.replaceAll("&#39;", "'")}`).not.toMatch(CONTRACTION);
  });

  it.each(PURPOSES)("%s names two-step verification as the admin does", (purpose) => {
    const message = signInLinkMessage(ADDRESS, purpose, LINK);
    expect(message.text).not.toMatch(/second factor|\benrol/iu);
  });

  it.each(PURPOSES)("%s carries nothing beyond the link: no address and no password", (purpose) => {
    const message = signInLinkMessage(ADDRESS, purpose, LINK);
    for (const part of [message.subject, message.text, message.html]) {
      expect(part).not.toContain(ADDRESS);
      expect(part.toLowerCase()).not.toMatch(/password:|temporary password|your password is/);
    }
    const withoutLink = [message.text, message.html]
      .join("\n")
      .replaceAll(LINK, "")
      .replaceAll(LINK.replaceAll("&", "&amp;"), "");
    expect(withoutLink).not.toMatch(/https?:\/\//);
  });

  it("words an account's first sign-in exactly as it always has", () => {
    const message = signInLinkMessage(ADDRESS, "account-created", LINK);
    expect(message.subject).toBe("Your QCMS account");
    expect(message.text).toBe(
      [
        "An account has been created for you on QCMS.",
        "",
        "Sign in to set your password and set up two-step verification:",
        LINK,
        "",
        "This link works once and expires in 72 hours.",
        "If you did not expect this message, you can ignore it.",
        "",
      ].join("\n"),
    );
    expect(message.html).toContain('<html lang="en">');
  });

  it("takes its words and its language from the catalog it is handed", () => {
    const welsh = {
      language: "cy",
      messages: {
        ...EMAIL_CATALOG.messages,
        "signIn.expiry":
          "Mae'r ddolen yn dod i ben mewn {hours, plural, zero {{hours} awr} one {{hours} awr} two {{hours} awr} few {{hours} awr} many {{hours} awr} other {{hours} awr}}.",
      },
    };
    const message = signInLinkMessage(ADDRESS, "reset", LINK, welsh);
    expect(message.html).toContain('<html lang="cy">');
    expect(message.text).toContain("Mae'r ddolen yn dod i ben mewn 72 awr.");
  });

  it("escapes markup in the link rather than letting it into the HTML", () => {
    const message = signInLinkMessage(
      ADDRESS,
      "reset",
      'https://admin.example.test/claim?x="><script>',
    );
    expect(message.html).not.toContain("<script>");
    expect(message.html).toContain("&quot;&gt;&lt;script&gt;");
  });
});

describe("adminLink", () => {
  it("resolves a path on the admin origin", () => {
    expect(adminLink("https://admin.example.test", "/claim?token=abc")).toBe(
      "https://admin.example.test/claim?token=abc",
    );
  });

  it.each([
    "https://evil.example.test/claim",
    "//evil.example.test/claim",
    "/\\evil.example.test/claim",
    "claim",
  ])("refuses %s, which is not a path on the admin origin", (path) => {
    expect(() => adminLink("https://admin.example.test", path)).toThrow();
  });
});
