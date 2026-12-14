import { CopyButton } from "@/components/copy-button";
import { t } from "@/lib/i18n/en";
import { displayRecoveryCode } from "@/lib/recovery-code-entry";
import { recoveryCodesText } from "@/lib/recovery-copy";

export function RecoveryCodes({ codes }: { readonly codes: readonly string[] }) {
  return (
    <>
      <ul
        aria-label={t("recovery.listLabel")}
        className="grid grid-cols-2 gap-2 rounded border border-(--color-border) bg-(--color-background-muted) p-3 font-mono text-sm tabular-nums text-(--color-text)"
      >
        {codes.map((code) => (
          <li key={code}>{displayRecoveryCode(code)}</li>
        ))}
      </ul>
      <CopyButton
        value={recoveryCodesText(codes)}
        action="recovery.copy"
        copied="recovery.copied"
        failed="recovery.copyFailed"
        statusTestId="qcms-recovery-copy-status"
      />
    </>
  );
}
