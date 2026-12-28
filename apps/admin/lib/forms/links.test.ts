import { describe, expect, it } from "vitest";

import { t } from "../i18n/index.ts";

import { blankDraft } from "./draft.ts";
import { messageForFormCode } from "./errors.ts";
import {
  isRevocable,
  linkStateKey,
  mintAvailability,
  mintedLinksCsv,
  mintedLinksFilename,
} from "./links.ts";
import { canFreezeDraft, freezeSummary, nextVersion } from "./publish.ts";
import type { MintedLink } from "./types.ts";

function minted(overrides: Partial<MintedLink> = {}): MintedLink {
  return {
    linkId: "lnk_one",
    environment: "prod",
    url: "https://forms.example.test/l/abc.def",
    expiresAt: "2030-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("link state presentation", () => {
  it("names every state with its own catalog key", () => {
    const keys = (["active", "consumed", "expired", "revoked"] as const).map(linkStateKey);
    expect(new Set(keys).size).toBe(4);
  });

  it("offers revoke only for a link that is still a live door", () => {
    expect(isRevocable("active")).toBe(true);
    expect(isRevocable("consumed")).toBe(false);
    expect(isRevocable("expired")).toBe(false);
    expect(isRevocable("revoked")).toBe(false);
  });
});

describe("the batch CSV export", () => {
  it("writes a header and one CRLF-separated row per link", () => {
    const csv = mintedLinksCsv([minted(), minted({ linkId: "lnk_two" })]);
    const lines = csv.split("\r\n");

    expect(lines[0]).toBe('"linkId","url","expiresAt"');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain('"lnk_one"');
    expect(lines[2]).toContain('"lnk_two"');
  });

  it("quotes a field that contains the separator, so no column can shift", () => {
    const csv = mintedLinksCsv([minted({ linkId: "lnk,with,commas" })]);
    expect(csv).toContain('"lnk,with,commas"');

    expect(csv.split("\r\n")[1]?.split('","')).toHaveLength(3);
  });

  it("doubles an embedded quote rather than ending the field early (RFC 4180)", () => {
    const csv = mintedLinksCsv([minted({ linkId: 'lnk_"quoted"' })]);
    expect(csv).toContain('"lnk_""quoted"""');
  });

  it("defuses a field a spreadsheet would execute on open", () => {
    // Keep formula-injection coverage even though normal minted URLs cannot start with spreadsheet formula prefixes.
    for (const lead of ["=", "+", "-", "@", "\t", "\r"]) {
      const csv = mintedLinksCsv([minted({ url: `${lead}FIXTURE_PAYLOAD` })]);
      expect(csv).toContain(`"'${lead}FIXTURE_PAYLOAD"`);
    }
  });

  it("leaves an ordinary field's text untouched inside its quotes", () => {
    const csv = mintedLinksCsv([minted({ url: "https://forms.example.test/l/abc.def" })]);
    expect(csv).toContain('"https://forms.example.test/l/abc.def"');
    expect(csv).not.toContain("'https");
  });

  it("names the file after the form it belongs to, with nothing a path could use", () => {
    expect(mintedLinksFilename("frm_vehicle_insurance")).toBe("frm_vehicle_insurance-links.csv");
    expect(mintedLinksFilename("../../etc/passwd")).toBe("------etc-passwd-links.csv");
  });
});

describe("the publish confirmation's freeze summary", () => {
  it("counts steps, distinct pins and rules of the draft that would be frozen", () => {
    const draft = {
      ...blankDraft("frm_demo", "en"),
      steps: [
        { stepId: "stp_one", title: { en: "One" }, items: [{ questionId: "q_a", version: 1 }] },
        { stepId: "stp_two", title: { en: "Two" }, items: [{ questionId: "q_b", version: 2 }] },
      ],
      rules: [
        { ruleId: "rul_a", when: { op: "answered" as const, questionId: "q_a" }, show: ["q_b"] },
      ],
    };

    expect(freezeSummary(draft)).toEqual({ steps: 2, pins: 2, rules: 1 });
  });

  it("reads a form with no draft as nothing to freeze", () => {
    expect(freezeSummary(null)).toEqual({ steps: 0, pins: 0, rules: 0 });
  });

  it("names v1 for a form that has never been published", () => {
    expect(nextVersion(undefined)).toBe(1);
    expect(nextVersion(3)).toBe(4);
  });
});

describe("offering the draft as a publish source", () => {
  const workflow = {
    enabled: true,
    environment: "test",
    canEdit: true,
    canPublish: true,
    canRelease: true,
    eligibleVersions: [1],
    preferredVersion: 1,
    currentVersion: 1,
  };

  it("needs Edit forms as well as Publish forms", () => {
    expect(canFreezeDraft(workflow)).toBe(true);
    expect(canFreezeDraft({ ...workflow, canEdit: false })).toBe(false);
    expect(canFreezeDraft({ ...workflow, canPublish: false })).toBe(false);
  });

  it("leaves the decision to the confirmation when no workflow was projected", () => {
    expect(canFreezeDraft(undefined)).toBe(true);
  });
});

describe("whether the screen offers minting", () => {
  it("offers it only for a form live in the environment on screen", () => {
    expect(mintAvailability({ status: "open", versions: [1] })).toBe("available");
    expect(mintAvailability({ status: "closed", versions: [1] })).toBe("available");
  });

  it("names the two reasons the API would refuse, rather than one", () => {
    expect(mintAvailability({ status: "unreleased", versions: [] })).toBe("no-version");
    expect(mintAvailability({ status: "unreleased", versions: [1] })).toBe("not-live");
  });
});

describe("the refusal a mint outside a live environment reads as", () => {
  it("is a sentence, not the API's own prose or a bare code", () => {
    const message = messageForFormCode("FORM_NOT_RELEASED");

    expect(message).toBe(t("forms.links.notLiveHere"));
    expect(message).not.toContain("FORM_NOT_RELEASED");
    expect(message).not.toMatch(/\{[a-z]+\}/iu);
  });
});
