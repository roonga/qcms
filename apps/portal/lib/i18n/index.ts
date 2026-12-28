import { createTranslator, type Catalog, type MessageParams } from "@roonga/qcms-ui/messages";

import { messages, type MessageKey } from "./en.ts";

export { messages };
export type { MessageKey, MessageParams };

/** What a translation of the portal supplies: one ICU template for every English key. */
export type PortalCatalog = Catalog<MessageKey>;

/**
 * The catalog the portal's chrome speaks, and its language, which `<html lang>` and the
 * plural forms follow. A form's own text carries the form's language instead.
 */
export const CATALOG: { readonly language: string; readonly messages: PortalCatalog } = {
  language: "en",
  messages,
};

export const t: (key: MessageKey, params?: MessageParams) => string = createTranslator(
  CATALOG.messages,
  CATALOG.language,
);
