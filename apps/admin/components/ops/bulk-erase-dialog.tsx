"use client";

import { useState } from "react";

import { Alert, Button, Dialog, Select, TextField } from "@/components/kit";
import { environmentLabel } from "@/lib/environment";
import { tPlural, t } from "@/lib/i18n/en";
import { isBulkEraseConfirmed } from "@/lib/ops/bulk-selection";
import type { ErasureReason } from "@/lib/ops/erasure";
import { DEFAULT_ERASURE_REASON, ERASURE_REASONS } from "@/lib/ops/erasure";

/** The typed-identifier confirmation of one erase over a page's selection, in one environment. */
export function BulkEraseDialog({
  count,
  identifier,
  environment,
  isPending,
  error,
  onConfirm,
  onClose,
}: {
  readonly count: number;
  /** The form's identifier, which the person types to confirm. */
  readonly identifier: string;
  readonly environment: string;
  readonly isPending: boolean;
  readonly error?: string | undefined;
  readonly onConfirm: (reason: ErasureReason) => void;
  readonly onClose: () => void;
}) {
  const [typed, setTyped] = useState("");
  const [reason, setReason] = useState<ErasureReason>(DEFAULT_ERASURE_REASON);
  const confirmed = isBulkEraseConfirmed(typed, identifier);

  return (
    <Dialog
      isOpen
      role="alertdialog"
      title={tPlural("ops.bulkErase.title.one", "ops.bulkErase.title.other", count, {
        environment: environmentLabel(environment),
      })}
      isDismissable={!isPending}
      isKeyboardDismissDisabled={isPending}
      onOpenChange={(isOpen) => {
        if (!isOpen && !isPending) onClose();
      }}
    >
      <div className="flex flex-col gap-4" data-testid="qcms-bulk-erase-dialog">
        <p className="text-sm text-(--color-text)">{t("ops.bulkErase.irreversible")}</p>
        <p className="text-sm text-(--color-text)">{t("ops.bulkErase.tombstonesStay")}</p>
        <p className="text-sm text-(--color-text)">{t("ops.bulkErase.consumersUnaffected")}</p>
        <p className="text-sm font-semibold" data-testid="qcms-bulk-erase-environment">
          {t("environment.inThis", { environment: environmentLabel(environment) })}
        </p>
        <Select
          label={t("ops.erase.reason")}
          value={reason}
          items={ERASURE_REASONS.map((entry) => ({
            label: t(`ops.erase.reason.${entry}`),
            value: entry,
          }))}
          onChange={(next) => {
            setReason(next as ErasureReason);
          }}
        />
        <TextField
          label={t("ops.bulkErase.confirmLabel", { name: identifier })}
          value={typed}
          isInvalid={typed !== "" && !confirmed}
          errorMessage={t("ops.bulkErase.mismatch")}
          onChange={setTyped}
        />
        {error !== undefined && <Alert variant="error">{error}</Alert>}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="danger"
            size="md"
            isDisabled={!confirmed || isPending}
            onPress={() => {
              onConfirm(reason);
            }}
          >
            {isPending
              ? t("ops.common.working")
              : tPlural("ops.bulkErase.confirm.one", "ops.bulkErase.confirm.other", count, {
                  environment: environmentLabel(environment),
                })}
          </Button>
          <Button variant="ghost" size="md" isDisabled={isPending} onPress={onClose}>
            {t("ops.common.cancel")}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
