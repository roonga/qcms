import type { Metadata } from "next";

import { AuthScreen } from "@/components/auth-screen";
import { Alert, Button, TextField } from "@/components/kit";
import { claimScreenCopy } from "@/lib/claim-copy";
import { claimHintFrom, type ClaimHint } from "@/lib/claim-link";
import { t } from "@/lib/i18n/en";
import { pageMetadata } from "@/lib/page-title";
import { MIN_PASSWORD_LENGTH } from "@/lib/server/config";

export async function generateMetadata({
  searchParams,
}: {
  readonly searchParams: Promise<Query>;
}): Promise<Metadata> {
  const params = await searchParams;
  const token = firstValue(params.token);
  const answer = withoutTokenMessage(params);
  if (token === undefined) {
    const refused = answer === undefined || answer.spent;
    return pageMetadata(t(refused ? "claim.refusedTitle" : "claim.title"));
  }
  // One screen, four states (issue 1319): the tab says which one, as the heading does.
  const hint = claimHintFrom(firstValue(params.purpose), firstValue(params.use));
  return pageMetadata(t(claimScreenCopy(hint).title));
}

type QueryValue = string | string[] | undefined;

type Query = Readonly<Record<string, QueryValue>>;

function firstValue(raw: QueryValue): string | undefined {
  if (typeof raw === "string") return raw;
  return Array.isArray(raw) ? raw[0] : undefined;
}

interface WithoutToken {
  readonly message: string;

  /** A spent link cannot be opened again, so the screen must not invite it. */
  readonly spent: boolean;
}

/** Only the markers that say something a person can act on; everything else is the link. */
function withoutTokenMessage(params: Query): WithoutToken | undefined {
  if (params.throttled !== undefined) return { message: t("signIn.throttled"), spent: false };
  if (params.passwordIncorrect !== undefined) {
    return { message: t("claim.passwordIncorrect"), spent: true };
  }
  return params.error !== undefined ? { message: t("signIn.error"), spent: false } : undefined;
}

/**
 * The emailed link lands here, outside the shell so its gates cannot redirect an account
 * that holds nothing yet. Nothing is asked of any server before the submit, so an unknown,
 * spent or expired token is refused there and never by opening the link.
 */
export default async function ClaimPage({
  searchParams,
}: {
  readonly searchParams: Promise<Query>;
}) {
  const params = await searchParams;
  const token = firstValue(params.token);

  if (token === undefined) {
    const answer = withoutTokenMessage(params);
    if (answer === undefined || answer.spent) {
      return (
        <AuthScreen title={t("claim.refusedTitle")}>
          <Alert variant="error">{answer?.message ?? t("claim.linkRefused")}</Alert>
        </AuthScreen>
      );
    }
    return (
      <AuthScreen title={t("claim.title")} intro={t("claim.useLinkAgain")}>
        <Alert variant="error">{answer.message}</Alert>
      </AuthScreen>
    );
  }

  const hint = claimHintFrom(firstValue(params.purpose), firstValue(params.use));
  const copy = claimScreenCopy(hint);
  return (
    <AuthScreen title={t(copy.title)} intro={t(copy.intro)}>
      {params.mismatch !== undefined && <Alert variant="error">{t("claim.mismatch")}</Alert>}
      {params.compromised !== undefined && (
        <Alert variant="error">{t("settings.passwordCompromised")}</Alert>
      )}
      {params.weak !== undefined && <Alert variant="error">{t("claim.weakPassword")}</Alert>}
      <form method="post" action="/claim/submit" className="flex flex-col gap-4">
        <input type="hidden" name="token" value={token} />
        {hint !== undefined && (
          <>
            <input type="hidden" name="purpose" value={hint.purpose} />
            <input type="hidden" name="passwordUse" value={hint.passwordUse} />
          </>
        )}
        <ClaimFields passwordUse={hint?.passwordUse ?? "set"} />
        <Button type="submit" variant="primary" size="md">
          {t("claim.action")}
        </Button>
      </form>
    </AuthScreen>
  );
}

/** A kept password is confirmed once; a password this link sets is typed twice. */
function ClaimFields({ passwordUse }: { readonly passwordUse: ClaimHint["passwordUse"] }) {
  if (passwordUse === "verify") {
    return (
      <TextField
        name="currentPassword"
        type="password"
        label={t("claim.current")}
        autoComplete="current-password"
        isRequired
      />
    );
  }
  return (
    <>
      <TextField
        name="newPassword"
        type="password"
        label={t("claim.new")}
        description={t("settings.passwordRules", { min: MIN_PASSWORD_LENGTH })}
        autoComplete="new-password"
        minLength={MIN_PASSWORD_LENGTH}
        isRequired
      />
      <TextField
        name="confirmPassword"
        type="password"
        label={t("claim.confirm")}
        autoComplete="new-password"
        minLength={MIN_PASSWORD_LENGTH}
        isRequired
      />
    </>
  );
}
