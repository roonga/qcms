import { redirect } from "next/navigation";
import type { Metadata } from "next";

import { AuthScreen } from "@/components/auth-screen";
import { ClearStoredConversation } from "@/components/clear-conversation";
import { SignInForm } from "@/components/sign-in-form";
import { authFailureMessage } from "@/lib/auth-failure-message";
import { t } from "@/lib/i18n/en";
import { pageMetadata } from "@/lib/page-title";
import { currentAdminSession, SHELL_HOME_PATH } from "@/lib/server/session";

/* The form submits in place, so a refusal keeps the address typed into it. It is still a
   real `method="post"` form, which is what a submit made before hydration reaches. */

export function generateMetadata(): Metadata {
  return pageMetadata(t("action.signIn"));
}

export default async function SignInPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Redirect authenticated visitors away so Back cannot leave a cached credential form available for
  // reposting.
  if ((await currentAdminSession()) !== undefined) redirect(SHELL_HOME_PATH);

  const params = await searchParams;
  const error = authFailureMessage(params);
  // NODE_ENV cannot identify local development: the dev Compose overlay runs production images too.
  const password =
    process.env.QCMS_DEV_LOGIN_PREFILL === "true" && typeof params.password === "string"
      ? params.password
      : "";

  return (
    <AuthScreen title={t("signIn.title")}>
      <ClearStoredConversation />
      <SignInForm
        action="/sign-in/submit"
        serverError={error}
        emailLabel={t("signIn.email")}
        passwordLabel={t("signIn.password")}
        submitLabel={t("action.signIn")}
        defaultEmail={typeof params.email === "string" ? params.email : ""}
        defaultPassword={password}
      />
    </AuthScreen>
  );
}
