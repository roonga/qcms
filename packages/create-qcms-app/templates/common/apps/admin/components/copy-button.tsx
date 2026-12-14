"use client";

import { useCallback, useState } from "react";

import { Button } from "@/components/kit";
import { t, type MessageKey } from "@/lib/i18n/en";
import { copyText } from "@/lib/recovery-copy";

/** Copies `value` and says what happened, because a clipboard write can be refused silently. */
export function CopyButton({
  value,
  action,
  copied,
  failed,
  statusTestId,
}: {
  readonly value: string;
  readonly action: MessageKey;
  readonly copied: MessageKey;
  readonly failed: MessageKey;
  readonly statusTestId: string;
}) {
  const [note, setNote] = useState("");

  const copy = useCallback(() => {
    const clipboard: Clipboard | undefined = navigator.clipboard;
    // copyText resolves every outcome and never rejects; no rejection handler can be reached.
    // eslint-disable-next-line qcms/no-unhandled-then -- copyText never rejects; see above
    void copyText(clipboard, value).then((outcome) => {
      setNote(t(outcome === "copied" ? copied : failed));
    });
  }, [value, copied, failed]);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="secondary" size="sm" onPress={copy}>
        {t(action)}
      </Button>
      <p
        aria-live="polite"
        data-testid={statusTestId}
        className="text-sm text-(--color-text-muted)"
      >
        {note}
      </p>
    </div>
  );
}
