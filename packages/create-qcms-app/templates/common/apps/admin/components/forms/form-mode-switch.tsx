import Link from "next/link";

import { AssistMark } from "@/components/forms/assist-mark";
import { t } from "@/lib/i18n/en";

export type FormEditMode = "hand" | "builder";

function PencilGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      width={16}
      height={16}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 3L8 18.5 4 20Z" />
      <path d="M14.5 6l3 3" />
    </svg>
  );
}

/**
 * The two ways to edit one form, as one control on both sides: the form's own screens and the
 * agent builder. Each segment is a link, and the side being shown is the current one.
 */
export function FormModeSwitch({
  current,
  handHref,
  builderHref,
}: {
  readonly current: FormEditMode;
  readonly handHref: string;
  readonly builderHref: string;
}) {
  return (
    <nav
      className="qcms-modeswitch"
      aria-label={t("forms.mode.label")}
      data-testid="qcms-form-mode-switch"
    >
      <Link
        href={handHref}
        className="qcms-modeswitch__option"
        aria-current={current === "hand" ? "page" : undefined}
        title={t("forms.mode.hand")}
        data-testid="qcms-form-mode-hand"
      >
        <PencilGlyph />
        <span className="qcms-modeswitch__label">{t("forms.mode.hand")}</span>
      </Link>
      <Link
        href={builderHref}
        className="qcms-modeswitch__option"
        aria-current={current === "builder" ? "page" : undefined}
        title={t("forms.mode.builder")}
        data-testid="qcms-form-mode-builder"
      >
        <AssistMark size={16} decorative />
        <span className="qcms-modeswitch__label">{t("forms.mode.builder")}</span>
      </Link>
    </nav>
  );
}
