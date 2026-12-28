import { describe, expect, it } from "vitest";

import { messages } from "./en";

/* What a respondent reads: no system words, and the short forms the admin uses. */
const BANNED: readonly (readonly [string, RegExp])[] = [
  ["session", /\bsessions?\b/iu],
  ["the server", /the server/iu],
  ["could not, cannot or is not", /could not|cannot|is not|does not|was not/iu],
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
