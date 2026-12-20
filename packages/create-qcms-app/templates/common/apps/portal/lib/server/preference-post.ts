import { RETURN_FIELD } from "../appearance";
import { DEFAULT_RETURN, safeReturnPath } from "./appearance-form";
import { portalBaseUrl } from "./config";
import { isSameOriginPost } from "./route-helpers";

/**
 * A no-JS preference post (appearance, the rail's collapse): a 303 back to the page it came
 * from, carrying the cookies the choice writes.
 */
export async function preferencePost(
  request: Request,
  cookiesFor: (form: FormData) => readonly string[],
): Promise<Response> {
  // Check origin before reading the request: a cross-site caller must not choose even the
  // refusal's redirect target.
  if (!isSameOriginPost(request)) return seeOther(DEFAULT_RETURN);

  const form = await readForm(request);
  const target = safeReturnPath(
    formField(form, RETURN_FIELD),
    request.headers.get("referer") ?? undefined,
    configuredBaseUrl(),
  );
  return seeOther(target, cookiesFor(form));
}

function seeOther(path: string, setCookies: readonly string[] = []): Response {
  const headers = new Headers({ Location: absoluteOnThisPortal(path) });
  for (const cookie of setCookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
}

/**
 * Configured rather than `request.url`, which carries an attacker-chosen `Host` on a
 * forged request. Falling back to the bare path stays safe because every path reaching
 * here has been through {@link safeReturnPath}.
 */
function absoluteOnThisPortal(path: string): string {
  const base = configuredBaseUrl();
  if (base === undefined) return path;
  try {
    return new URL(path, base).toString();
  } catch {
    return path;
  }
}

async function readForm(request: Request): Promise<FormData> {
  try {
    return await request.formData();
  } catch {
    return new FormData();
  }
}

function configuredBaseUrl(): string | undefined {
  try {
    return portalBaseUrl();
  } catch {
    return undefined;
  }
}

/** One form field as a string, or `undefined` for an absent field or an uploaded file. */
export function formField(form: FormData, name: string): string | undefined {
  const value = form.get(name);
  return typeof value === "string" ? value : undefined;
}
