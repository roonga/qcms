"use client";

import { ScreenError } from "@/components/shell/screen-error";
import { t } from "@/lib/i18n/en";

/**
 * The shell itself could not render, which is what a refused or unreachable session read looks
 * like. There is no shell to keep here, so the page carries the product's own name and the retry.
 */
export default function AdminError({ reset }: { readonly reset: () => void }) {
  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-5 p-4"
    >
      <p className="qcms-wordmark text-center text-xs">{t("app.title")}</p>
      <ScreenError onRetry={reset} />
    </main>
  );
}
