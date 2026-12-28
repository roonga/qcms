import { t } from "../i18n/index.ts";

import type { FormAvailability } from "./types.ts";

/** Open or Closed with the version it applies to; Not live alone where nothing is released. */
export function availabilityText(
  status: FormAvailability,
  releasedVersion: number | null | undefined,
): string {
  const word = t(`forms.status.${status}`);
  if (status === "unreleased" || releasedVersion == null) return word;
  return t("forms.status.withLiveVersion", { status: word, version: releasedVersion });
}
