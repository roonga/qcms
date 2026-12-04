import { Select } from "@/components/kit";
import { ListFilters } from "@/components/list-filters";
import { t } from "@/lib/i18n/en";
import type { WebhookOpsFilters } from "@/lib/ops/list-filters";

export interface WebhookFilterForm {
  readonly formId: string;
  readonly slug: string;
}

export function WebhookListFilters({
  forms,
  filters,
}: {
  readonly forms: readonly WebhookFilterForm[];
  readonly filters: WebhookOpsFilters;
}) {
  const { formId, activeCount } = filters;

  return (
    <ListFilters activeCount={activeCount} clearHref="/webhooks">
      <Select
        name="form"
        label={t("ops.area.webhooks.filter.form")}
        defaultValue={formId ?? ""}
        placeholder={t("ops.area.webhooks.filter.formAll")}
        items={[
          { label: t("ops.area.webhooks.filter.formAll"), value: "" },
          ...forms.map((form) => ({ label: form.slug, value: form.formId })),
        ]}
      />
    </ListFilters>
  );
}
