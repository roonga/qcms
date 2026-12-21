import Link from "next/link";

import { AuthScreen } from "@/components/auth-screen";
import { t } from "@/lib/i18n/en";
import { pageMetadata } from "@/lib/page-title";

export const metadata = pageMetadata(t("notFound.title"));

/** Replaces Next's built-in page, whose un-nonced `<style>` the style policy refuses (SEC-9). */
export default function NotFound() {
  return (
    <AuthScreen title={t("notFound.title")} intro={t("notFound.body")}>
      <div>
        <Link href="/" className="qcms-text-link">
          {t("notFound.home")}
        </Link>
      </div>
    </AuthScreen>
  );
}
