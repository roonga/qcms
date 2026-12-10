import { FieldHelp } from "@/components/help-tip";
import { Select, TextField } from "@/components/kit";
import { RailFilters } from "@/components/rail-filters";
import { t } from "@/lib/i18n/en";
import { LIBRARY_SEARCH_MAX_LENGTH } from "@/lib/library-search";
import type { QuestionListFilters } from "@/lib/questions/list-filters";
import { QUESTION_TYPES } from "@/lib/questions/types";

export function QuestionsListFilters({ filters }: { readonly filters: QuestionListFilters }) {
  const { status, type, search, activeCount } = filters;

  return (
    <RailFilters activeCount={activeCount} clearHref="/questions">
      <FieldHelp help={t("questions.filter.searchHint")}>
        <TextField
          name="q"
          label={t("questions.filter.search")}
          defaultValue={search}
          maxLength={LIBRARY_SEARCH_MAX_LENGTH}
        />
      </FieldHelp>
      <Select
        name="status"
        label={t("questions.filter.status")}
        defaultValue={status ?? ""}
        placeholder={t("questions.filter.statusAll")}
        items={[
          { label: t("questions.filter.statusAll"), value: "" },
          { label: t("questions.status.draft"), value: "draft" },
          { label: t("questions.status.published"), value: "published" },
          { label: t("questions.status.deprecated"), value: "deprecated" },
        ]}
      />
      <Select
        name="type"
        label={t("questions.filter.type")}
        defaultValue={type ?? ""}
        placeholder={t("questions.filter.typeAll")}
        items={[
          { label: t("questions.filter.typeAll"), value: "" },
          ...QUESTION_TYPES.map((value) => ({ label: t(`questions.type.${value}`), value })),
        ]}
      />
    </RailFilters>
  );
}
