import { describe, expect, it } from "vitest";

import { messages, PRODUCT_NAME, t } from "./index.ts";

/*
 * The assistant's own prose is held to this vocabulary by the API's system prompt. A card is
 * written by the admin rather than by the model, so the same words have to be kept out here.
 */
const BUILDER_WORDS: readonly string[] = [
  "frm_",
  "q_",
  "stp_",
  "rul_",
  "opt_",
  "grp_",
  "lnk_",
  "slug",
  "minted",
  "pinnable",
  "unpinned",
  "unpublished",
  "draft v1",
  "BFF",
  "release",
];

/*
 * Releasing a withheld event is not the forms word docs/WORKSPACE_ACCESS.md section 5 keeps out
 * of card copy, and the screen control for it says release, so the card has to match it.
 */
const EXEMPT: Readonly<Record<string, readonly string[]>> = {
  release: ["agent.card.response.unflag.title", "membership.agentAudit.act.response.unflag"],
};

const CARD_PREFIXES: readonly string[] = [
  "agent.card.",
  "forms.assist.",
  "membership.agentAudit.act.",
];

function cardCopy(): readonly (readonly [string, string])[] {
  return Object.entries(messages).filter(([key]) =>
    CARD_PREFIXES.some((prefix) => key.startsWith(prefix)),
  );
}

describe("the words a card uses", () => {
  it("covers the card catalogue", () => {
    expect(cardCopy().length).toBeGreaterThan(80);
  });

  for (const word of BUILDER_WORDS) {
    it(`never says ${word}`, () => {
      const allowed = EXEMPT[word] ?? [];
      const offenders = cardCopy()
        .filter(([key, text]) => {
          return !allowed.includes(key) && text.toLowerCase().includes(word.toLowerCase());
        })
        .map(([key]) => key);
      expect(offenders).toEqual([]);
    });
  }
});

/*
 * Data-model words the form builder, the question library and the shared library no longer say.
 * Other areas still use some of them until their own wording pass, so the scan is by prefix.
 */
const PLAIN_PREFIXES: readonly string[] = [
  "forms.bench.",
  "forms.builder.",
  "forms.columns.",
  "forms.create.",
  "forms.empty.",
  "forms.filter.",
  "forms.group.",
  "forms.issue.",
  "forms.json.",
  "forms.op.",
  "forms.operand.",
  "forms.picker.",
  "forms.rule.",
  "forms.rules.",
  "forms.save.",
  "forms.sentence.",
  "forms.step.",
  "forms.steps.",
  "forms.validation.",
  "forms.warning.",
  "questions.",
  "site.library.",
];

const PLAIN_BANNED: readonly (readonly [string, RegExp])[] = [
  ["pin", /\b(un|re)?pin(s|ned|ning|nable)?\b/iu],
  ["freeze", /\b(freez\w*|froze\w*)/iu],
  ["deprecate", /deprecat/iu],
  ["identifier", /\bidentifiers?\b/iu],
  ["slug", /\bslugs?\b/iu],
  ["instance", /\binstances?\b/iu],
  ["engine", /\bengine\b/iu],
  ["compile", /\bcompil\w*/iu],
  ["render", /\brender\w*/iu],
  ["scope", /\bscopes?\b/iu],
  ["evaluate", /\bevaluat\w*/iu],
  ["locale", /\blocales?\b/iu],
  ["stands alone", /\bstands? alone\b|\bstandalone\b/iu],
  ["branch", /\bbranch(es)?\b/iu],
  ["operator", /\boperators?\b/iu],
  ["dangling", /\bdangling\b/iu],
  ["an internal rule number", /\bR\d\b/u],
  ["an ADR number", /\bADR-/u],
];

function plainCopy(): readonly (readonly [string, string])[] {
  return Object.entries(messages)
    .filter(([key]) => PLAIN_PREFIXES.some((prefix) => key.startsWith(prefix)))
    .map(([key, text]) => [key, text.replaceAll(/\{\w+\}/gu, "")] as const);
}

describe("the words the form builder and question library use", () => {
  it("covers the builder and library catalogue", () => {
    expect(plainCopy().length).toBeGreaterThan(400);
  });

  for (const [word, pattern] of PLAIN_BANNED) {
    it(`never says ${word}`, () => {
      const offenders = plainCopy()
        .filter(([, text]) => pattern.test(text))
        .map(([key]) => key);
      expect(offenders).toEqual([]);
    });
  }

  it("names each answer limit on a card as the question editor does", () => {
    const pairs = [
      ["minLength", "minLength"],
      ["maxLength", "maxLength"],
      ["min", "min"],
      ["max", "max"],
      ["minSelected", "minSelected"],
      ["maxSelected", "maxSelected"],
      ["pattern", "pattern"],
      ["integer", "integer"],
      ["decimalPlaces", "decimalPlaces"],
      ["dateMin", "earliest"],
      ["dateMax", "latest"],
    ] as const;
    for (const [card, editor] of pairs) {
      expect(messages[`forms.assist.definition.field.${card}`]).toBe(
        messages[`questions.constraint.${editor}`],
      );
    }
    expect(messages["forms.assist.definition.constraints"]).toBe(
      messages["questions.editor.constraints"],
    );
  });
});

/* Publishing, versions, links and form settings, held to the same plain words plus their own. */
const PUBLISH_COPY_PREFIXES: readonly string[] = [
  "forms.history.",
  "forms.lifecycle.",
  "forms.links.",
  "forms.move.",
  "forms.publicLink.",
  "forms.publish.",
  "forms.releases.",
  "forms.settings.",
  "forms.versions.",
  "forms.workflow.",
];

/* The build stamps on a version name the tools that built it, so they keep those tools' words. */
const PUBLISH_COPY_EXEMPT: readonly string[] = [
  "forms.history.build",
  "forms.history.column.build",
];

const PUBLISH_BANNED: readonly (readonly [string, RegExp])[] = [
  ...PLAIN_BANNED,
  ["immutable", /\bimmutable\b/iu],
  ["deployment", /\bdeployments?\b/iu],
  ["seeded", /\bseeded\b/iu],
  ["committed", /\bcommit(ted|s)?\b/iu],
  ["session", /\bsessions?\b/iu],
  ["token", /\btokens?\b/iu],
  ["the server", /\bthe server\b/iu],
  ["challenge", /\bchallenges?\b/iu],
  ["a capitalised approver mid-sentence", /\S\s+Approver\b/u],
];

function publishCopy(): readonly (readonly [string, string])[] {
  return Object.entries(messages)
    .filter(([key]) => PUBLISH_COPY_PREFIXES.some((prefix) => key.startsWith(prefix)))
    .filter(([key]) => !PUBLISH_COPY_EXEMPT.includes(key))
    .map(([key, text]) => [key, text.replaceAll(/\{\w+\}/gu, "")] as const);
}

describe("the words publishing, versions and links use", () => {
  it("covers the publishing catalogue", () => {
    expect(publishCopy().length).toBeGreaterThan(350);
  });

  for (const [word, pattern] of PUBLISH_BANNED) {
    it(`never says ${word}`, () => {
      const offenders = publishCopy()
        .filter(([, text]) => pattern.test(text))
        .map(([key]) => key);
      expect(offenders).toEqual([]);
    });
  }
});

describe("the product name", () => {
  it("is never written into a value, so renaming it is one edit", () => {
    const literal = Object.entries(messages)
      .filter(([, text]) => /\bQCMS\b/u.test(text))
      .map(([key]) => key);
    expect(literal).toEqual([]);
  });

  it("fills every {product} placeholder, with or without other values", () => {
    expect(t("signIn.title")).toBe(`Sign in to ${PRODUCT_NAME}`);
    expect(t("app.pageTitle", { page: "Forms" })).toBe(`Forms - ${PRODUCT_NAME}`);
  });
});

/* Responses, erasure, webhooks and deliveries: the respondent's record is a response, never a session. */
const OPERATIONS_PREFIXES: readonly string[] = ["operations.", "ops."];

const OPERATIONS_BANNED: readonly (readonly [string, RegExp])[] = [
  ...PLAIN_BANNED,
  ["endpoint", /\bendpoints?\b/iu],
  ["dead-letter", /dead[- ]letter/iu],
  ["tombstone", /tombstone/iu],
  ["session", /\bsessions?\b/iu],
  ["consumer", /\bconsumers?\b/iu],
  ["data controller", /data controller/iu],
  ["payload", /\bpayloads?\b/iu],
  ["HMAC", /\bHMAC\b/u],
  ["redeliver", /redeliver/iu],
  ["withheld", /\bwithheld\b/iu],
  ["ledger", /\bledger\b/iu],
  ["hash", /\bhash\b/iu],
  ["append-only", /append-only/iu],
  ["operate", /\boperat(e|es|ional)\b/iu],
  ["deployment", /\bdeployments?\b/iu],
  ["the server", /\bthe server\b/iu],
  ["query string", /query string/iu],
  ["a capitalised approver mid-sentence", /\S\s+Approver\b/u],
];

function operationsCopy(): readonly (readonly [string, string])[] {
  return Object.entries(messages)
    .filter(([key]) => OPERATIONS_PREFIXES.some((prefix) => key.startsWith(prefix)))
    .map(([key, text]) => [key, text.replaceAll(/\{\w+\}/gu, "")] as const);
}

describe("the words responses, erasure and webhooks use", () => {
  it("covers the operations catalogue", () => {
    expect(operationsCopy().length).toBeGreaterThan(350);
  });

  for (const [word, pattern] of OPERATIONS_BANNED) {
    it(`never says ${word}`, () => {
      const offenders = operationsCopy()
        .filter(([, text]) => pattern.test(text))
        .map(([key]) => key);
      expect(offenders).toEqual([]);
    });
  }
});

/* Access, the workspace screens, site configuration and the audit sentences. */
const ACCESS_PREFIXES: readonly string[] = ["access.", "audit.", "membership.", "site."];

const ACCESS_BANNED: readonly (readonly [string, RegExp])[] = [
  ["pin", /\b(un|re)?pin(s|ned|ning|nable)?\b/iu],
  ["freeze", /\b(freez\w*|froze\w*)/iu],
  ["deprecate", /deprecat/iu],
  ["identifier", /\bidentifiers?\b/iu],
  ["unclaimed or claimed", /\b(un)?claim(ed|s)?\b/iu],
  ["endpoint", /\bendpoints?\b/iu],
  ["respondent link", /respondent links?/iu],
  ["agent builder", /agent builder/iu],
  ["a response role", /response role/iu],
  ["redeliver", /redeliver/iu],
  ["a capitalised approver mid-sentence", /\S\s+Approver\b/u],
];

function accessCopy(): readonly (readonly [string, string])[] {
  return Object.entries(messages)
    .filter(([key]) => ACCESS_PREFIXES.some((prefix) => key.startsWith(prefix)))
    .map(([key, text]) => [key, text.replaceAll(/\{\w+\}/gu, "")] as const);
}

describe("the words access, site configuration and the audit use", () => {
  it("covers the access catalogue", () => {
    expect(accessCopy().length).toBeGreaterThan(600);
  });

  for (const [word, pattern] of ACCESS_BANNED) {
    it(`never says ${word}`, () => {
      const offenders = accessCopy()
        .filter(([, text]) => pattern.test(text))
        .map(([key]) => key);
      expect(offenders).toEqual([]);
    });
  }
});

/* Signing in, setting up an account and My account: the second step is two-step verification. */
const SIGN_IN_PREFIXES: readonly string[] = [
  "challenge.",
  "claim.",
  "enroll.",
  "forcedPassword.",
  "recovery.",
  "settings.",
  "signIn.",
  "site.",
];

describe("the words signing in and My account use", () => {
  const copy = Object.entries(messages).filter(([key]) =>
    SIGN_IN_PREFIXES.some((prefix) => key.startsWith(prefix)),
  );

  it("covers the sign-in catalogue", () => {
    expect(copy.length).toBeGreaterThan(250);
  });

  for (const [word, pattern] of [
    ["second factor", /second factor/iu],
    ["enrol", /\benrol/iu],
  ] as const) {
    it(`never says ${word}`, () => {
      expect(copy.filter(([, text]) => pattern.test(text)).map(([key]) => key)).toEqual([]);
    });
  }
});

/* The assistant's chrome, its step labels and its cards. */
const ASSISTANT_PREFIXES: readonly string[] = ["agent.", "builder.", "forms.assist."];

const ASSISTANT_BANNED: readonly (readonly [string, RegExp])[] = [
  ["freeze", /\b(freez\w*|froze\w*)/iu],
  ["deprecate", /deprecat/iu],
  ["identifier", /\bidentifiers?\b/iu],
  ["endpoint", /\bendpoints?\b/iu],
  ["dead letter", /dead[- ]letters?/iu],
  ["tombstone", /tombstone/iu],
  ["session", /\bsessions?\b/iu],
  ["consumer", /\bconsumers?\b/iu],
  ["payload", /payload/iu],
  ["withheld", /withheld/iu],
  ["redeliver", /redeliver/iu],
  ["respondent link", /respondent links?/iu],
  ["agent builder", /agent builder/iu],
  ["metadata", /metadata/iu],
  ["deployment", /deployment/iu],
  ["the server", /the server/iu],
  ["a capitalised approver mid-sentence", /\S\s+Approver\b/u],
];

describe("the words the assistant uses", () => {
  const copy = Object.entries(messages)
    .filter(([key]) => ASSISTANT_PREFIXES.some((prefix) => key.startsWith(prefix)))
    .map(([key, text]) => [key, text.replaceAll(/\{\w+\}/gu, "")] as const);

  it("covers the assistant catalogue", () => {
    expect(copy.length).toBeGreaterThan(500);
  });

  for (const [word, pattern] of ASSISTANT_BANNED) {
    it(`never says ${word}`, () => {
      expect(copy.filter(([, text]) => pattern.test(text)).map(([key]) => key)).toEqual([]);
    });
  }
});

/* A possessive 's is not a contraction, so only the words that take "is" or "has" are listed. */
const CONTRACTION = new RegExp(
  [
    /\wn['’]t\b/u.source,
    /\w['’](?:re|ve|ll|m|d)\b/u.source,
    /\b(?:it|that|there|here|what|who|where|how|when|why|he|she|let)['’]s\b/u.source,
  ].join("|"),
  "iu",
);

describe("the catalogue's full forms", () => {
  it("has no contraction", () => {
    const offenders = Object.entries(messages).filter(([, text]) => CONTRACTION.test(text));
    expect(offenders.map(([key]) => key)).toEqual([]);
  });

  it("tells a contraction from a possessive", () => {
    for (const text of ["can't", "can’t", "you're", "it's", "There’s", "we'll", "you've", "I'm"]) {
      expect(text).toMatch(CONTRACTION);
    }
    for (const text of ["the form's links", "{name}'s access", "nobody’s access", "respondents'"]) {
      expect(text).not.toMatch(CONTRACTION);
    }
  });
});
