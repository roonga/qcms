/**
 * The logo upload's limits, restated for the file picker: the admin loads neither the database
 * package nor kernel code (R2), and `logo.test.ts` pins each value to the API's own.
 */

export const LOGO_ACCEPT = "image/png,image/jpeg,image/svg+xml,.svg";

export const LOGO_MAX_BYTES = 524_288;

export const LOGO_MAX_SIDE = 4_096;

/** Formatted from the cap rather than written beside it, so the sentence cannot drift from it. */
export const LOGO_MAX_LABEL = `${String(LOGO_MAX_BYTES / 1024)} KB`;

export type LogoSizeRefusal = "empty" | "tooLarge";

export function logoSizeRefusal(bytes: number): LogoSizeRefusal | undefined {
  if (bytes === 0) return "empty";
  if (bytes > LOGO_MAX_BYTES) return "tooLarge";
  return undefined;
}

/** A stored logo's key: the lowercase hex SHA-256 of its bytes. */
const LOGO_KEY = /^[0-9a-f]{64}$/u;

export function isLogoKey(key: string): boolean {
  return LOGO_KEY.test(key);
}

/** Where the builder preview loads a form's logo from: the admin's own origin, never the portal's. */
export function formLogoSrc(formId: string, key: string | null | undefined): string | undefined {
  if (key == null || !isLogoKey(key)) return undefined;
  return `/forms/${encodeURIComponent(formId)}/logos/${key}`;
}
