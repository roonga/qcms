import { enableTwoFactor, proxiedSession, signInEmail } from "@/lib/server/auth-api";
import { twoFactorOptional } from "@/lib/server/config";
import { pendingEnrollmentCookie, recoveryCodesCookie } from "@/lib/server/enrollment";
import {
  authRefused,
  authThrottled,
  cookiesFrom,
  formField,
  isSameOriginPost,
  redirectAfterPost,
  redirectWithGenericFailure,
} from "@/lib/server/route-helpers";
import {
  CHANGE_PASSWORD_PATH,
  ENROLL_PATH,
  SHELL_HOME_PATH,
  SIGN_IN_PATH,
} from "@/lib/server/session";

/* Two shapes, one handler: the form's own post, and the `fetch` the page makes once it has
   hydrated. The second exists so a refusal stays on the page, because the failure redirect
   is value-free by design and the address cannot travel in a URL. */

type SignInOutcome =
  | { readonly next: `/${string}`; readonly cookies: readonly string[] }
  | { readonly failure: "error" | "throttled" };

export async function POST(request: Request): Promise<Response> {
  const asJson = request.headers.get("accept")?.includes("application/json") === true;
  if (!isSameOriginPost(request)) return answer({ failure: "error" }, asJson);
  return answer(await signIn(request), asJson);
}

async function signIn(request: Request): Promise<SignInOutcome> {
  const form = await request.formData();
  const email = formField(form, "email");
  const password = formField(form, "password");
  if (email === undefined || password === undefined) return { failure: "error" };

  const signedIn = await signInEmail(request.headers, { email, password });
  if (authRefused(signedIn)) {
    return { failure: authThrottled(signedIn) ? "throttled" : "error" };
  }

  const cookies = cookiesFrom(signedIn);
  const body = (await signedIn.json()) as { twoFactorRedirect?: boolean };
  if (body.twoFactorRedirect === true) return { next: "/two-factor/challenge", cookies };

  // Read the session with newly issued response cookies; the browser has not received them yet.
  const issuedCookie = cookies.map((c) => c.split(";")[0]).join("; ");
  const sessionHeaders = new Headers(request.headers);
  sessionHeaders.set("cookie", issuedCookie);
  const session = await proxiedSession(sessionHeaders);

  // Change the bootstrap password before provisioning any second-factor secret or recovery codes.
  if (session?.user.mustChangePassword === true) return { next: CHANGE_PASSWORD_PATH, cookies };

  const enrolled = session?.user.twoFactorEnabled === true;
  if (enrolled || twoFactorOptional()) return { next: SHELL_HOME_PATH, cookies };

  // Carry freshly issued enrollment material in short-lived cookies; stored recovery codes cannot be read
  // back.
  const provisioned = await enableTwoFactor(request.headers, password, issuedCookie);
  if (authRefused(provisioned)) {
    throw new Error(`Failed to provision 2FA enrollment (${String(provisioned.status)})`);
  }
  const { totpURI, backupCodes } = (await provisioned.json()) as {
    totpURI: string;
    backupCodes: string[];
  };
  return {
    next: ENROLL_PATH,
    cookies: [...cookies, pendingEnrollmentCookie(totpURI), recoveryCodesCookie(backupCodes)],
  };
}

function answer(outcome: SignInOutcome, asJson: boolean): Response {
  if ("failure" in outcome) {
    return asJson
      ? Response.json({ ok: false, reason: outcome.failure }, { status: 401 })
      : redirectWithGenericFailure(SIGN_IN_PATH, outcome.failure);
  }
  if (!asJson) return redirectAfterPost(outcome.next, outcome.cookies);
  // The browser applies these the same way it applies a redirect's, and the page then
  // navigates itself to `next`.
  const response = Response.json({ ok: true, next: outcome.next }, { status: 200 });
  for (const cookie of outcome.cookies) response.headers.append("set-cookie", cookie);
  return response;
}
