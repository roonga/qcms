"use client";

import { AuthScreen } from "@/components/auth-screen";
import { Button } from "@/components/kit";
import { t } from "@/lib/i18n/en";

/**
 * The shell itself could not render, which is what a refused or unreachable session read looks
 * like. There is no shell to keep, so the page takes the shape every other full-page admin
 * screen has: one card, the wordmark under it.
 */
export default function AdminError({ reset }: { readonly reset: () => void }) {
  return (
    <AuthScreen title={t("shell.error.title")} intro={t("shell.error.body")}>
      <div>
        <Button variant="primary" size="md" onPress={reset}>
          {t("shell.error.retry")}
        </Button>
      </div>
    </AuthScreen>
  );
}
