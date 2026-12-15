import type { AdminSession } from "./session.ts";
import { adminApiFetch } from "./api.ts";
import { isLogoKey } from "../forms/logo.ts";

/** The three raster types the API ever stores; anything else is refused as a miss. */
const SERVED_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export interface FormLogo {
  readonly contentType: string;
  readonly body: ReadableStream<Uint8Array> | null;
}

/**
 * A logo the API says is bound to this form, or `undefined` for every refusal alike. The
 * upstream path is built from the encoded form id and a key that has passed the shape check.
 */
export async function getFormLogo(
  session: AdminSession,
  formId: string,
  key: string,
): Promise<FormLogo | undefined> {
  if (!isLogoKey(key)) return undefined;
  const upstream = await adminApiFetch(
    session,
    `/forms/${encodeURIComponent(formId)}/logos/${key}`,
  );
  if (!upstream.ok) {
    await upstream.body?.cancel();
    return undefined;
  }
  const contentType = upstream.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (contentType === undefined || !SERVED_TYPES.has(contentType)) {
    await upstream.body?.cancel();
    return undefined;
  }
  return { contentType, body: upstream.body };
}
