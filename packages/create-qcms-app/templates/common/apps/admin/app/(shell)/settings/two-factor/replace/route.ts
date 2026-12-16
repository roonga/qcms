import { enableTwoFactorOnSession } from "@/lib/server/auth-api";
import { pendingEnrollmentCookie, recoveryCodesCookie } from "@/lib/server/enrollment";
import { startSecondFactorReplacement } from "@/lib/server/my-account";
import {
  authRefused,
  authThrottled,
  formField,
  isSameOriginPost,
  redirectAfterPost,
  redirectWithGenericFailure,
} from "@/lib/server/route-helpers";
import { ENROLL_PATH, requireAdminSessionForRequest } from "@/lib/server/session";

const SETTINGS_PATH = "/settings";
const SECTION = "#two-factor";

/** The vendor's refusal for an account whose enrolled factor is still verified. */
const ALREADY_ENABLED = "TOTP_ALREADY_ENABLED";

interface Enrolment {
  readonly totpURI: string;
  readonly backupCodes: string[];
}

async function refusalCode(response: Response): Promise<string | undefined> {
  const body: unknown = await response.json().catch(() => undefined);
  const { code } = (body ?? {}) as { code?: unknown };
  return typeof code === "string" ? code : undefined;
}

/**
 * The enrolment call is the password check, and the only one made here: the vendor judges the
 * password (`dist/plugins/two-factor/index.mjs:109` <!-- expect: if (!await validatePassword(ctx, { -->)
 * before the enrolled factor (`:133` <!-- expect: TWO_FACTOR_ERROR_CODES.TOTP_ALREADY_ENABLED -->),
 * and writes nothing on the way to that refusal. One call rather than two keeps a replacement
 * inside the vendor's limit of three requests per ten seconds on `/two-factor/*`
 * (`dist/plugins/two-factor/index.mjs:341-347` <!-- expect: path.startsWith("/two-factor/") -->).
 */
export async function POST(request: Request): Promise<Response> {
  if (!isSameOriginPost(request))
    return redirectWithGenericFailure(SETTINGS_PATH, "factorError", SECTION);

  const session = await requireAdminSessionForRequest();
  if (session instanceof Response) return session;

  const password = formField(await request.formData(), "password");
  if (password === undefined)
    return redirectWithGenericFailure(SETTINGS_PATH, "factorError", SECTION);

  const proof = await enableTwoFactorOnSession(request.headers, password);
  // An account whose factor row was left unverified by the parking this replaced: the vendor
  // enrols over such a row, which is the only way back for one parked before this change, and
  // the URI and codes it answers with are the new ones.
  if (!authRefused(proof)) return enrolment(await proof.json());
  if (authThrottled(proof))
    return redirectWithGenericFailure(SETTINGS_PATH, "factorThrottled", SECTION);
  if ((await refusalCode(proof)) !== ALREADY_ENABLED) {
    return redirectWithGenericFailure(SETTINGS_PATH, "factorError", SECTION);
  }

  // The password is proved and the refusal wrote nothing. The replacement is held beside the
  // live factor, which goes on working until a code from the replacement verifies.
  const started = await startSecondFactorReplacement(session);
  if (!started.ok) return redirectWithGenericFailure(SETTINGS_PATH, "factorError", SECTION);
  const { totpURI } = (await started.json()) as { readonly totpURI: string };
  return redirectAfterPost(ENROLL_PATH, [pendingEnrollmentCookie(totpURI)]);
}

/** The URI and the codes cross to the enrolment screen in its own short-lived cookies. */
function enrolment(body: unknown): Response {
  const { totpURI, backupCodes } = body as Enrolment;
  return redirectAfterPost(ENROLL_PATH, [
    pendingEnrollmentCookie(totpURI),
    recoveryCodesCookie(backupCodes),
  ]);
}
