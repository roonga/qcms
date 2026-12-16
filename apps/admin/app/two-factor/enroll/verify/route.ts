import { generateBackupCodes, verifyTotp } from "@/lib/server/auth-api";
import { clearEnrollmentCookie, recoveryCodesCookie } from "@/lib/server/enrollment";
import { verifySecondFactorReplacement } from "@/lib/server/my-account";
import {
  authRefused,
  authThrottled,
  cookiesFrom,
  formField,
  isSameOriginPost,
  redirectAfterPost,
  redirectWithGenericFailure,
} from "@/lib/server/route-helpers";
import type { AdminSession } from "@/lib/server/session";
import { ENROLL_PATH, SIGN_IN_PATH, requireEnrollingSessionForRequest } from "@/lib/server/session";

const RECOVERY_CODES_PATH = "/two-factor/recovery-codes";

/* Keep enrollment cookies on refusal so a typo does not discard the secret already added to the
   authenticator. */
export async function POST(request: Request): Promise<Response> {
  if (!isSameOriginPost(request)) return redirectWithGenericFailure(ENROLL_PATH);

  // Guard this endpoint too: a provisional account must change its bootstrap password before binding a
  // second factor.
  const session = await requireEnrollingSessionForRequest();
  if (session instanceof Response) return session;

  const form = await request.formData();
  const code = formField(form, "code");
  if (code === undefined) return redirectWithGenericFailure(ENROLL_PATH);

  // A replacement proves itself against the secret held beside the live factor, which the
  // vendor knows nothing about, so it never reaches the vendor's verify.
  if (session.twoFactorEnabled) {
    return finishReplacement(request, session, formField(form, "password"), code);
  }

  const verified = await verifyTotp(request.headers, code);

  if (authRefused(verified)) {
    return redirectWithGenericFailure(ENROLL_PATH, authThrottled(verified) ? "throttled" : "error");
  }

  // A first enrolment depends on the session the vendor mints here. A replacement verifies on
  // a session that already carries a factor, so no new cookie comes back and none is owed.
  const cookies = cookiesFrom(verified);
  if (cookies.length === 0 && !session.twoFactorEnabled) {
    return redirectAfterPost(`${SIGN_IN_PATH}?expired=1`);
  }

  // Keep the newly issued recovery codes until their display consumes them; only the TOTP URI is finished
  // here.
  return redirectAfterPost(RECOVERY_CODES_PATH, [...cookies, clearEnrollmentCookie()]);
}

/**
 * Swap the held replacement in, then issue recovery codes through the vendor's password-gated
 * endpoint. The password gates the codes alone: the code proves the swap, and only an app
 * holding the pending secret can produce one.
 */
async function finishReplacement(
  request: Request,
  session: AdminSession,
  password: string | undefined,
  code: string,
): Promise<Response> {
  if (password === undefined) return redirectWithGenericFailure(ENROLL_PATH);

  const swapped = await verifySecondFactorReplacement(session, code);
  if (!swapped.ok) return redirectWithGenericFailure(ENROLL_PATH);

  const generated = await generateBackupCodes(request.headers, password);
  // The factor is already replaced and the codes the account held still work, so a refusal
  // here costs the new codes and nothing else. Saying "enrolment failed" would be a lie, and
  // so would the generic refusal: the panel is told what did happen, where the retry is.
  if (authRefused(generated)) {
    return redirectAfterPost("/settings?codesAfterReplace=1#recovery-codes");
  }
  const { backupCodes } = (await generated.json()) as { readonly backupCodes: string[] };
  return redirectAfterPost(RECOVERY_CODES_PATH, [
    recoveryCodesCookie(backupCodes),
    clearEnrollmentCookie(),
  ]);
}
