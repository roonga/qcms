import type { Metadata } from "next";

import { MessageScreen } from "@/components/message-screen";
import { t } from "@/lib/i18n/en";
import { documentTitle } from "@/lib/page-title";
import { portalBrand } from "@/lib/server/theme";

// Absolute: the layout's template does not reach a file in its own segment.
export function generateMetadata(): Metadata {
  return { title: { absolute: documentTitle(t("notFound.title"), portalBrand().name) } };
}

/** Every unmatched address, an unknown environment's included (ADR-09). */
export default function NotFound() {
  return <MessageScreen tone="neutral" title={t("notFound.title")} body={t("notFound.body")} />;
}
