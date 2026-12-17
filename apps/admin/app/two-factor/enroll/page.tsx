import { redirect } from "next/navigation";
import QRCode from "qrcode";
import type { Metadata } from "next";

import { AuthScreen } from "@/components/auth-screen";
import { CopyButton } from "@/components/copy-button";
import { Button, TextField } from "@/components/kit";
import { authFailureMessage } from "@/lib/auth-failure-message";
import { t } from "@/lib/i18n/en";
import { pageMetadata } from "@/lib/page-title";
import { groupSetupKey } from "@/lib/setup-key";
import { pendingEnrollment } from "@/lib/server/enrollment";
import { requireEnrollingSession, SIGN_IN_PATH } from "@/lib/server/session";

export function generateMetadata(): Metadata {
  return pageMetadata(t("enroll.title"));
}

const SETUP_KEY_LABEL_ID = "qcms-setup-key-label";

/* Render QR SVG inline server-side so no image URL carries the TOTP secret into logs; the labelled key is
   its accessible alternative. */
export default async function EnrollPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireEnrollingSession();
  const error = authFailureMessage(await searchParams);

  const totpUri = await pendingEnrollment();
  if (totpUri === undefined) redirect(`${SIGN_IN_PATH}?expired=1`);

  // An account that still holds a factor is replacing it, which is a different promise to
  // the person: the app they use now stops working.
  const replacing = session.twoFactorEnabled;
  const secret = new URL(totpUri).searchParams.get("secret") ?? "";
  const qrSvg = await QRCode.toString(totpUri, {
    type: "svg",
    // The QR code's own light quiet zone must survive every theme; a wrapper background cannot guarantee it.
    margin: 2,
    width: 200,
  });

  return (
    <AuthScreen
      title={t(replacing ? "enroll.replaceTitle" : "enroll.title")}
      intro={t(replacing ? "enroll.replaceIntro" : "enroll.intro")}
      error={error}
    >
      <div
        aria-hidden="true"
        className="qcms-qr"
        // This SVG comes only from the server-generated otpauth URI; no user-supplied markup enters it.
        dangerouslySetInnerHTML={{ __html: qrSvg }}
      />
      {/* Not a field: a key nobody types into is text to read back, shown the way the
   recovery codes are, and no browser is offered it to remember. */}
      <div className="flex flex-col gap-2">
        <span id={SETUP_KEY_LABEL_ID} className="text-sm font-medium text-(--color-text)">
          {t("enroll.manualLabel")}
        </span>
        <p
          aria-describedby={SETUP_KEY_LABEL_ID}
          data-testid="qcms-setup-key"
          className="rounded border border-(--color-border) bg-(--color-background-muted) p-3 font-mono text-sm tracking-wider break-all text-(--color-text)"
        >
          {groupSetupKey(secret)}
        </p>
      </div>
      <CopyButton
        value={secret}
        action="enroll.copyKey"
        copied="enroll.keyCopied"
        failed="enroll.keyCopyFailed"
        statusTestId="qcms-setup-key-copy-status"
      />
      <form method="post" action="/two-factor/enroll/verify" className="flex flex-col gap-4">
        <TextField
          name="code"
          label={t("enroll.codeLabel")}
          inputMode="numeric"
          autoComplete="one-time-code"
          isRequired
        />
        {/* Only a replacement asks: it is the password the new recovery codes are issued
   against, not a second gate on the swap, which the code itself proves. */}
        {replacing ? (
          <TextField
            name="password"
            type="password"
            label={t("enroll.replacePasswordLabel")}
            description={t("enroll.replacePasswordDescription")}
            autoComplete="current-password"
            isRequired
          />
        ) : null}
        <Button type="submit" variant="primary" size="md">
          {t("action.verify")}
        </Button>
      </form>
    </AuthScreen>
  );
}
