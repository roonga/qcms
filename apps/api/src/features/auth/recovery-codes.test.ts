import { describe, expect, it } from "vitest";

import {
  generateRecoveryCodes,
  RECOVERY_CODE_ALPHABET,
  RECOVERY_CODE_COUNT,
  RECOVERY_CODE_LENGTH,
} from "./recovery-codes.js";

/** Bytes 0, 1, 2, ... across calls, so every symbol of the alphabet is reached in order. */
function countingFill(): (into: Uint8Array<ArrayBuffer>) => void {
  let next = 0;
  return (into) => {
    for (let index = 0; index < into.length; index += 1) {
      into[index] = next % 256;
      next += 1;
    }
  };
}

describe("the recovery-code alphabet", () => {
  it("is Crockford base32 upper case, so no glyph can be read two ways", () => {
    expect(RECOVERY_CODE_ALPHABET).toBe("0123456789ABCDEFGHJKMNPQRSTVWXYZ");
    for (const ambiguous of ["I", "L", "O", "U"]) {
      expect(RECOVERY_CODE_ALPHABET).not.toContain(ambiguous);
    }
    expect(RECOVERY_CODE_ALPHABET).toBe(RECOVERY_CODE_ALPHABET.toUpperCase());
  });

  it("divides a byte evenly, which is what makes folding a draw onto it unbiased", () => {
    expect(RECOVERY_CODE_ALPHABET.length).toBe(32);
    expect(256 % RECOVERY_CODE_ALPHABET.length).toBe(0);
    expect(new Set(RECOVERY_CODE_ALPHABET).size).toBe(RECOVERY_CODE_ALPHABET.length);
  });
});

describe("a generated set", () => {
  it("holds the stated number of distinct codes of the stated length", () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(RECOVERY_CODE_COUNT);
    expect(new Set(codes).size).toBe(RECOVERY_CODE_COUNT);
    for (const code of codes) expect(code).toHaveLength(RECOVERY_CODE_LENGTH);
  });

  it("draws every symbol from the alphabet and nothing else", () => {
    const codes = [
      ...generateRecoveryCodes(),
      ...generateRecoveryCodes(),
      ...generateRecoveryCodes(),
    ];
    for (const code of codes) {
      for (const symbol of code) expect(RECOVERY_CODE_ALPHABET).toContain(symbol);
    }
  });

  it("maps consecutive bytes onto consecutive symbols", () => {
    const [first] = generateRecoveryCodes(countingFill());
    expect(first).toBe(RECOVERY_CODE_ALPHABET.slice(0, RECOVERY_CODE_LENGTH));
  });

  it("does not repeat a code over many draws", () => {
    const seen = new Set<string>();
    for (let round = 0; round < 50; round += 1) {
      for (const code of generateRecoveryCodes()) seen.add(code);
    }
    expect(seen.size).toBe(50 * RECOVERY_CODE_COUNT);
  });
});
