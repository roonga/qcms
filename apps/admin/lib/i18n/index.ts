import { createTranslator, type Catalog, type MessageParams } from "@roonga/qcms-ui/messages";

import { messages, type MessageKey } from "./en.ts";

export { messages };
export type { MessageKey, MessageParams };

/** What a translation of the admin supplies: one ICU template for every English key. */
export type AdminCatalog = Catalog<MessageKey>;

/**
 * The catalog the admin speaks, and its language, which `<html lang>` and the plural
 * forms follow. Swapping one means swapping both; `QCMS_LOCALE` formats and picks neither.
 */
export const CATALOG: { readonly language: string; readonly messages: AdminCatalog } = {
  language: "en",
  messages,
};

/** The product name every `{product}` placeholder reads, so renaming the admin is one edit. */
export const PRODUCT_NAME = "QCMS";

export const t: (key: MessageKey, params?: MessageParams) => string = createTranslator(
  CATALOG.messages,
  CATALOG.language,
  { product: PRODUCT_NAME },
);
