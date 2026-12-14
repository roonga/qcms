import { enableTwoFactorOnSession } from "@/lib/server/auth-api";
import { pendingEnrollmentCookie, recoveryCodesCookie } from "@/lib/server/enrollment";
import { parkSecondFactor } from "@/lib/server/my-account";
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
 * The first enrolment call is the password check: the vendor judges the password
 * (`dist/plugins/two-factor/index.mjs:109` <!-- expect: if (!await validatePassword(ctx, { -->)
 * before the enrolled factor (`:133` <!-- expect: TWO_FACTOR_ERROR_CODES.TOTP_ALREADY_ENABLED -->),
 * on an endpoint it rate limits. Nothing is parked until a password reaches that refusal.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isSameOriginPost(request))
    return redirectWithGenericFailure(SETTINGS_PATH, "factorError", SECTION);

  const session = await requireAdminSessionForRequest();
  if (session instanceof Response) return session;

  const password = formField(await request.formData(), "password");
  if (password === undefined)
    return redirectWithGenericFailure(SETTINGS_PATH, "factorError", SECTION);

  const first = await enableTwoFactorOnSession(request.headers, password);
  // A factor parked by an earlier attempt enrols on the first call, so there is nothing
  // left to park and the material in hand is the new one.
  if (!authRefused(first)) return enrolment(await first.json());
  if (authThrottled(first))
    return redirectWithGenericFailure(SETTINGS_PATH, "factorThrottled", SECTION);
  if ((await refusalCode(first)) !== ALREADY_ENABLED) {
    return redirectWithGenericFailure(SETTINGS_PATH, "factorError", SECTION);
  }

  const parked = await parkSecondFactor(session);
  if (!parked.ok) return redirectWithGenericFailure(SETTINGS_PATH, "factorError", SECTION);

  const provisioned = await enableTwoFactorOnSession(request.headers, password);
  if (authRefused(provisioned)) {
    return redirectWithGenericFailure(
      SETTINGS_PATH,
      authThrottled(provisioned) ? "factorThrottled" : "factorError",
      SECTION,
    );
  }
  return enrolment(await provisioned.json());
}

/** The URI and the codes cross to the enrolment screen in its own short-lived cookies. */
function enrolment(body: unknown): Response {
  const { totpURI, backupCodes } = body as Enrolment;
  return redirectAfterPost(ENROLL_PATH, [
    pendingEnrollmentCookie(totpURI),
    recoveryCodesCookie(backupCodes),
  ]);
}
