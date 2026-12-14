/**
 * Recovery codes are read off a screen and typed back, and the vendor compares them as
 * exact strings, so the alphabet has to be one nobody can misread: Crockford base32 upper
 * case, which drops I, L, O and U.
 */
export const RECOVERY_CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Twelve symbols over 32 is about 60 bits. */
export const RECOVERY_CODE_LENGTH = 12;

export const RECOVERY_CODE_COUNT = 10;

/**
 * A byte holds a whole number of alphabets (256 = 8 x 32), so folding one onto the
 * alphabet is already uniform and no draw is ever rejected. A test pins the ratio,
 * because an alphabet of another size would need rejection sampling here.
 */
function symbolOf(byte: number): string {
  return RECOVERY_CODE_ALPHABET[byte % RECOVERY_CODE_ALPHABET.length] ?? "";
}

/**
 * The entropy source. `Uint8Array<ArrayBuffer>` rather than a bare `Uint8Array`, because
 * `getRandomValues` refuses a view over shared memory and the type says so.
 */
type RandomFill = (into: Uint8Array<ArrayBuffer>) => void;

/** Only a test passes a fill of its own. */
function drawCode(fill: RandomFill): string {
  const bytes = new Uint8Array(RECOVERY_CODE_LENGTH);
  fill(bytes);
  return Array.from(bytes, symbolOf).join("");
}

/**
 * Distinct codes, because a repeat would be one code presented as two: the vendor drops
 * every entry equal to the code that was spent.
 */
export function generateRecoveryCodes(
  fill: RandomFill = (into) => {
    crypto.getRandomValues(into);
  },
): string[] {
  const codes = new Set<string>();
  while (codes.size < RECOVERY_CODE_COUNT) codes.add(drawCode(fill));
  return [...codes];
}
