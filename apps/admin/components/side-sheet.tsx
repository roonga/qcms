"use client";

import type { FormEvent, ReactNode } from "react";

import { SheetDialog, SheetHeading, SheetModal, SheetOverlay } from "@/components/kit";
import { t } from "@/lib/i18n/en";

/** A sheet whose heading row holds the form's own submit, so the whole sheet is the form. */
export interface SheetForm {
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  readonly testId?: string;
}

/**
 * A modal sheet at the inline end of the window, and a bottom sheet on the phone: Close first
 * in the heading row, then the title, then the sheet's own actions. Focus is trapped inside and
 * returns to whatever opened it.
 */
export function SideSheet({
  title,
  onClose,
  isDismissable = true,
  actions,
  form,
  testId,
  children,
}: {
  readonly title: string;
  readonly onClose: () => void;
  /** False while an act is pending, which also turns Close off. */
  readonly isDismissable?: boolean;
  readonly actions?: ReactNode;
  readonly form?: SheetForm;
  readonly testId?: string;
  readonly children: ReactNode;
}) {
  const head = (close: () => void) => (
    <div className="qcms-sheet__head">
      <button
        type="button"
        className="qcms-sheet__close"
        aria-label={t("sheet.close")}
        disabled={!isDismissable}
        onClick={close}
      >
        <svg aria-hidden="true" width={16} height={16} viewBox="0 0 16 16" fill="none">
          <path
            d="M3 3l10 10M13 3L3 13"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
          />
        </svg>
      </button>
      <SheetHeading slot="title" className="qcms-sheet__title">
        {title}
      </SheetHeading>
      {actions !== undefined && <div className="qcms-sheet__actions">{actions}</div>}
    </div>
  );

  return (
    <SheetOverlay
      isOpen
      isDismissable={isDismissable}
      isKeyboardDismissDisabled={!isDismissable}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      className="qcms-sheet__overlay"
    >
      <SheetModal className="qcms-sheet">
        <SheetDialog
          className="qcms-sheet__dialog"
          {...(testId === undefined ? {} : { "data-testid": testId })}
        >
          {({ close }) =>
            form === undefined ? (
              <>
                {head(close)}
                <div className="qcms-sheet__body">{children}</div>
              </>
            ) : (
              <form
                className="qcms-sheet__form"
                noValidate
                onSubmit={form.onSubmit}
                {...(form.testId === undefined ? {} : { "data-testid": form.testId })}
              >
                {head(close)}
                <div className="qcms-sheet__body">{children}</div>
              </form>
            )
          }
        </SheetDialog>
      </SheetModal>
    </SheetOverlay>
  );
}
