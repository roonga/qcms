import { claimAccount, enableTwoFactor } from "@/lib/server/auth-api";
import { CLAIM_PATH, claimRefusalOf } from "@/lib/server/claim";
import { pendingEnrollmentCookie, recoveryCodesCookie } from "@/lib/server/enrollment";
import {
  authRefused,
  authThrottled,
  cookiesFrom,
  formField,
  isSameOriginPost,
  redirectAfterPost,
} from "@/lib/server/route-helpers";
import { ENROLL_PATH, SIGN_IN_PATH } from "@/lib/server/session";

/**
 * The claim POST. No session guard: the emailed token is what identifies the account, and
 * the API refuses one that is unknown, used, expired or bound to a different account. The
 * chosen password provisions the second factor in the same request, exactly as the
 * forced-change handler does, so it never has to be held for a later screen.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isSameOriginPost(request)) return claimRedirect("linkRefused");

  const form = await request.formData();
  const token = formField(form, "token");
  const newPassword = formField(form, "newPassword");
  const currentPassword = formField(form, "currentPassword");
  const confirmPassword = formField(form, "confirmPassword");
  if (token === undefined) return claimRedirect("linkRefused");

  // A factor-only reset asks for the password the account kept, once. Which the link is
  // stays the API's decision: it refuses either shape the purpose does not call for.
  const password = newPassword ?? currentPassword;
  if (password === undefined) return claimRedirect("weak", token);
  if (newPassword !== undefined && newPassword !== confirmPassword) {
    return claimRedirect("mismatch", token);
  }

  const claimed = await claimAccount(request.headers, { token, password });
  return authRefused(claimed)
    ? refusedClaim(claimed, token)
    : enrolAfterClaim(request, claimed, password);
}

async function refusedClaim(claimed: Response, token: string): Promise<Response> {
  if (authThrottled(claimed)) return claimRedirect("throttled");
  const refusal = await claimRefusalOf(claimed);
  if (refusal === "link") return claimRedirect("linkRefused");
  if (refusal === "compromised") return claimRedirect("compromised", token);
  if (refusal === "passwordIncorrect") return claimRedirect("passwordIncorrect");
  return refusal === "weak" ? claimRedirect("weak", token) : claimRedirect("error");
}

/**
 * Provision enrolment while the chosen password is still in this request. A claim always
 * ends at the second factor: `QCMS_ADMIN_2FA=optional` relaxes sign-in for accounts that
 * are already claimed, never the claim, which the API writes only once a factor verifies.
 */
async function enrolAfterClaim(
  request: Request,
  claimed: Response,
  password: string,
): Promise<Response> {
  const cookies = cookiesFrom(claimed);
  const body = (await claimed.json()) as { twoFactorRedirect?: boolean };
  if (body.twoFactorRedirect === true) {
    return redirectAfterPost("/two-factor/challenge", cookies);
  }

  const issuedCookie = cookies.map((value) => value.split(";")[0]).join("; ");
  const provisioned = await enableTwoFactor(request.headers, password, issuedCookie);
  if (authRefused(provisioned)) return redirectAfterPost(SIGN_IN_PATH, cookies);
  const { totpURI, backupCodes } = (await provisioned.json()) as {
    totpURI: string;
    backupCodes: string[];
  };
  return redirectAfterPost(ENROLL_PATH, [
    ...cookies,
    pendingEnrollmentCookie(totpURI),
    recoveryCodesCookie(backupCodes),
  ]);
}

type ClaimMarker =
  | "linkRefused"
  | "error"
  | "throttled"
  | "mismatch"
  | "compromised"
  | "weak"
  | "passwordIncorrect";

/**
 * Retyping fixes a mismatch and a refused password, so those three keep the token and the
 * form. A throttle, an unexplained refusal, a spent link and a wrong kept password do not:
 * the last of those spends the link, so the remedy is a resend rather than another try.
 */
const KEEPS_TOKEN = new Set<ClaimMarker>(["mismatch", "compromised", "weak"]);

function claimRedirect(marker: ClaimMarker, token?: string): Response {
  const query = new URLSearchParams();
  if (token !== undefined && KEEPS_TOKEN.has(marker)) query.set("token", token);
  query.set(marker, "1");
  return redirectAfterPost(`${CLAIM_PATH}?${query.toString()}`);
}
