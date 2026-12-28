import type { Metadata } from "next";

import { t } from "./i18n/index.ts";

/** A screen whose entity read was refused still needs an identifying tab title, so the route id stands in for the name. */

export type FormSection =
  | "builder"
  | "rules"
  | "preview"
  | "versions"
  | "publish"
  | "move"
  | "links"
  | "responses"
  | "webhooks"
  | "availability"
  | "erase";

export function pageMetadata(page: string): Metadata {
  return { title: t("app.pageTitle", { page }) };
}

/** Use the same section catalog key as heading, breadcrumb and rail so one destination cannot acquire multiple names. */
export function formSectionName(section: FormSection, subject: string): string {
  return t("title.formSection", { section: t(`forms.tab.${section}`), subject });
}
