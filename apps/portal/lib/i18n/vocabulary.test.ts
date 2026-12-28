import { describe, expect, it } from "vitest";

import { messages } from "./index";

/* What a respondent reads: no system words, and no contractions. A possessive 's is not one. */
const CONTRACTION = new RegExp(
  [
    /\wn['’]t\b/u.source,
    /\w['’](?:re|ve|ll|m|d)\b/u.source,
    /\b(?:it|that|there|here|what|who|where|how|when|why|he|she|let)['’]s\b/u.source,
  ].join("|"),
  "iu",
);

const BANNED: readonly (readonly [string, RegExp])[] = [
  ["session", /\bsessions?\b/iu],
  ["the server", /the server/iu],
  ["a contraction", CONTRACTION],
  ["republished", /republish/iu],
];

describe("the words the portal uses", () => {
  const copy = Object.entries(messages);

  it("covers the portal catalogue", () => {
    expect(copy.length).toBeGreaterThan(100);
  });

  for (const [word, pattern] of BANNED) {
    it(`never says ${word}`, () => {
      expect(copy.filter(([, text]) => pattern.test(text)).map(([key]) => key)).toEqual([]);
    });
  }
});
