"use client";

import { Button } from "@/components/kit";
import { t } from "@/lib/i18n/en";

/**
 * What a failed screen shows in place of the framework's own error page: the reason in the
 * product's words and the one act that can clear it. The boundary passes `retry`, which
 * re-fetches the failed segment, so a read that failed once is tried again without a reload.
 */
export function ScreenError({ onRetry }: { readonly onRetry: () => void }) {
  return (
    <div className="flex flex-col gap-4" data-testid="qcms-screen-error">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold text-(--color-text)">{t("shell.error.title")}</h1>
        <p className="text-sm text-(--color-text-muted)">{t("shell.error.body")}</p>
      </div>
      <div>
        <Button variant="primary" size="md" onPress={onRetry}>
          {t("shell.error.retry")}
        </Button>
      </div>
    </div>
  );
}
