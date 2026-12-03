import { FieldHelp } from "@/components/help-tip";
import { Select, TextField } from "@/components/kit";
import { ListFilters } from "@/components/list-filters";
import { t } from "@/lib/i18n/en";
import { LIBRARY_SEARCH_MAX_LENGTH } from "@/lib/library-search";
import {
  OPERATIONS_INTAKES,
  OPERATIONS_SORTS,
  operationsClearHref,
  type OperationsListState,
} from "@/lib/ops/operations-forms";

/** The forms table's own filters. The table is the picker for one form's operational screens. */
export function OperationsListFilters({ state }: { readonly state: OperationsListState }) {
  const { search, intake, sort, activeCount } = state;

  return (
    <ListFilters activeCount={activeCount} clearHref={operationsClearHref(state)}>
      {state.environment !== undefined && (
        <input type="hidden" name="env" value={state.environment} />
      )}
      <FieldHelp help={t("operations.filter.searchHint")}>
        <TextField
          name="q"
          label={t("operations.filter.search")}
          defaultValue={search}
          maxLength={LIBRARY_SEARCH_MAX_LENGTH}
        />
      </FieldHelp>
      <Select
        name="availability"
        label={t("operations.filter.intake")}
        defaultValue={intake ?? ""}
        placeholder={t("operations.filter.intakeAll")}
        items={[
          { label: t("operations.filter.intakeAll"), value: "" },
          ...OPERATIONS_INTAKES.map((value) => ({ label: t(`operations.intake.${value}`), value })),
        ]}
      />
      <Select
        name="sort"
        label={t("operations.filter.sort")}
        defaultValue={sort}
        items={OPERATIONS_SORTS.map((value) => ({
          label: t(`operations.filter.sort.${value}`),
          value,
        }))}
      />
    </ListFilters>
  );
}
