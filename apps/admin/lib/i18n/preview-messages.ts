import type { RendererMessages } from "@roonga/qcms-ui";

import { t } from "./index";

/** The renderer's control chrome in every preview, from this app's catalog. */
export const PREVIEW_RENDERER_MESSAGES: RendererMessages = {
  selectPlaceholder: t("preview.respondent.selectPlaceholder"),
  selectClear: t("preview.respondent.selectClear"),
  selectClearNamed: t("preview.respondent.selectClearNamed"),
  repeatRemoveConfirm: t("preview.respondent.removeConfirm"),
  repeatRemoveConfirmAction: t("preview.respondent.removeConfirmAction"),
  repeatRemoveCancel: t("preview.respondent.removeCancel"),
  numberDecimalComma: t("preview.respondent.decimalComma"),
};
