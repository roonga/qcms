import { describe, expect, it } from "vitest";

import { PublishWarning, PublishWarningCode, publishWarningLocation } from "./index.js";

type MutuallyAssignable<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
const codesInLockstep: MutuallyAssignable<PublishWarning["code"], PublishWarningCode> = true;

const samples: { raw: unknown; location: string }[] = [
  {
    raw: {
      code: "MULTICHOICE_SAME_STEP_TARGET",
      message: "Rule reveals a same-step question from a multiChoice answer",
      path: {
        rule: "rul_condition_details",
        question: "q_preexisting_conditions",
        target: "q_condition_notes",
        step: "stp_health",
      },
    },
    location:
      'rule "rul_condition_details" reading question "q_preexisting_conditions" and showing question "q_condition_notes" in step "stp_health"',
  },
  {
    raw: {
      code: "PATTERN_CLASS_SET_AMBIGUOUS",
      message: "Pattern character class contains an unescaped '&&'",
      path: { question: "q_policy_number" },
    },
    location: 'pattern of question "q_policy_number"',
  },
  {
    raw: {
      code: "DATE_BOUNDS_NOT_COMPARABLE",
      message: "One bound is a fixed date and the other moves with today",
      path: { question: "q_travel_date" },
    },
    location: 'date bounds of question "q_travel_date"',
  },
  {
    raw: {
      code: "CONSENT_CONDITION_NEVER_MATCHES",
      message: "A consent answer is true or absent, so equals false can never match",
      path: { rule: "rul_declined_terms", question: "q_terms_agreed" },
    },
    location: 'question "q_terms_agreed" in rule "rul_declined_terms"',
  },
];

describe("PublishWarning", () => {
  it("codes and union variants stay in lockstep (compile-time)", () => {
    expect(codesInLockstep).toBe(true);
    expect(PublishWarningCode.options).toHaveLength(4);
  });

  it("samples cover every code", () => {
    const covered = new Set(samples.map((sample) => (sample.raw as { code: string }).code));
    for (const code of PublishWarningCode.options) {
      expect(covered, `no sample covers ${code}`).toContain(code);
    }
  });

  it.each(samples)("parses and locates $raw.code", ({ raw, location }) => {
    const warning = PublishWarning.parse(raw);
    expect(publishWarningLocation(warning)).toBe(location);
  });

  it("rejects a warning with no message", () => {
    expect(
      PublishWarning.safeParse({
        code: "PATTERN_CLASS_SET_AMBIGUOUS",
        message: "",
        path: { question: "q_policy_number" },
      }).success,
    ).toBe(false);
  });

  it("rejects an unknown code: the union is closed", () => {
    expect(
      PublishWarning.safeParse({ code: "NOT_A_WARNING", message: "hm", path: {} }).success,
    ).toBe(false);
  });
});
