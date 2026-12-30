/**
 * Lower-case Latin letters and digits joined by single hyphens, cut to `maxLength` at most.
 * Accents are dropped; text with no Latin letter or digit gives the empty string.
 */
export function shortNameFrom(text: string, maxLength: number): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-/u, "")
    .slice(0, maxLength)
    .replace(/-$/u, "");
}
