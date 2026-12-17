import type { RendererMessages } from "@roonga/qcms-ui";

import { t } from "@/lib/i18n/en";

/** The renderer's control chrome, from this app's catalog; `{label}` stays for the renderer. */
export const RENDERER_MESSAGES: RendererMessages = {
  selectPlaceholder: t("select.placeholder"),
  selectClear: t("select.clear"),
  selectClearNamed: t("select.clearNamed"),
  repeatRemoveConfirm: t("repeat.removeConfirm"),
  repeatRemoveConfirmAction: t("repeat.removeConfirmAction"),
  repeatRemoveCancel: t("repeat.removeCancel"),
  numberDecimalComma: t("number.decimalComma"),
};
