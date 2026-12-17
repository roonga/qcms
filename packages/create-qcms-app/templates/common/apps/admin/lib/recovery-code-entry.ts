/**
 * The length the API's generator issues, mirrored across the two deployables the way the
 * cookie names are. A code of exactly this length once separators are removed is one of
 * that generator's, whose alphabet is upper case, so case and spacing in it carry nothing.
 */
const CURRENT_CODE_LENGTH = 12;

/**
 * Verification is an exact string match, so an older code, whose alphabet was mixed case,
 * is passed through as typed rather than folded into a shape it never had.
 */
export function normalizeRecoveryCode(entered: string): string {
  const trimmed = entered.trim();
  const bare = trimmed.replaceAll(/[\s-]+/gu, "");
  return bare.length === CURRENT_CODE_LENGTH ? bare.toUpperCase() : trimmed;
}

const DISPLAY_GROUP = 4;

/** Grouped for reading back. A code of any other length is shown exactly as it was issued. */
export function displayRecoveryCode(code: string): string {
  if (code.length !== CURRENT_CODE_LENGTH) return code;
  const groups: string[] = [];
  for (let at = 0; at < code.length; at += DISPLAY_GROUP) {
    groups.push(code.slice(at, at + DISPLAY_GROUP));
  }
  return groups.join(" ");
}
