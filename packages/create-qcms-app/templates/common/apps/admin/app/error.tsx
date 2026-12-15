"use client";

import { AuthScreen } from "@/components/auth-screen";
import { Button } from "@/components/kit";
import { t } from "@/lib/i18n/en";

/**
 * The shell itself could not render, so there is no shell to keep: the page takes the shape
 * every other full-page admin screen has, one card with the wordmark under it. `retry`
 * re-fetches, where `reset` would only re-render what already failed, and a client boundary
 * exports no metadata, so React's own title element names the tab.
 */
export default function AdminError({ retry }: { readonly retry: () => void }) {
  return (
    <AuthScreen title={t("shell.error.title")} intro={t("shell.error.body")}>
      <title>{t("app.pageTitle", { page: t("shell.error.title") })}</title>
      <div>
        <Button variant="primary" size="md" onPress={retry}>
          {t("shell.error.retry")}
        </Button>
      </div>
    </AuthScreen>
  );
}
