import { FieldHelp } from "@/components/help-tip";
import { Select, TextField } from "@/components/kit";
import { activeFilterCount, RailFilters } from "@/components/rail-filters";
import { RailCount, RailFrame, RailTree, type RailTreeItem } from "@/components/rail-frame";
import { t } from "@/lib/i18n/en";
import { LIBRARY_SEARCH_MAX_LENGTH } from "@/lib/library-search";
import { formContextHref } from "@/lib/ops/form-contexts";
import {
  OPERATIONS_INTAKES,
  OPERATIONS_SORTS,
  operationsClearHref,
  type OperationsFormRow,
  type OperationsListState,
} from "@/lib/ops/operations-forms";
import { operationsRailItems } from "@/lib/shell/area-rails";
import { OPERATIONS_PATH } from "@/lib/shell/modes";

/* The rows are already the current workspace's, because the switcher in the top bar is the only chooser:
   the rail names forms, never workspaces. */

/** The form whose screens are being served. */
export interface OperationsRailForm {
  readonly formId: string;
  /** Its slug, which is what Operations calls a form, or its id where the form read was refused. */
  readonly name: string;
  /** Whether it belongs to the workspace this rail lists; a form from another one gets no row. */
  readonly inWorkspace: boolean;
}

export function OperationsFormsRail({
  state,
  forms,
  showQueues,
  currentForm,
}: {
  readonly state: OperationsListState;
  readonly forms: readonly OperationsFormRow[];
  readonly showQueues: boolean;
  readonly currentForm?: OperationsRailForm;
}) {
  const { search, intake, sort, activeCount } = state;
  const rows: RailTreeItem[] = forms.map((form) => ({
    key: `form:${form.formId}`,
    href: formContextHref(form.formId, "responses"),
    label: form.slug,
    current: form.formId === currentForm?.formId,
  }));
  // A filter or a page boundary can leave the served form out of the rows above, and its row is
  // the one the screen marks.
  const unlisted =
    currentForm?.inWorkspace === true && !rows.some((row) => row.current)
      ? [
          {
            key: `form:${currentForm.formId}`,
            href: formContextHref(currentForm.formId, "responses"),
            label: currentForm.name,
            current: true,
          },
        ]
      : [];
  const items = [...operationsRailItems("forms", showQueues), ...unlisted, ...rows];

  return (
    <RailFrame
      subject={t("shell.mode.operations.name")}
      testId="qcms-operations-rail"
      {...(currentForm === undefined ? {} : { crumbs: { form: currentForm.name } })}
      {...(activeCount > 0
        ? { count: <RailCount>{activeFilterCount(activeCount)}</RailCount> }
        : {})}
      {...(items.length === 0 ? {} : { sections: <RailTree items={items} /> })}
      filters={
        <RailFilters
          activeCount={activeCount}
          clearHref={operationsClearHref(state)}
          // The rows these filters select are the area's, so applying them lands on the list
          // whichever Operations screen the rail is drawn beside.
          action={OPERATIONS_PATH}
        >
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
              ...OPERATIONS_INTAKES.map((value) => ({
                label: t(`operations.intake.${value}`),
                value,
              })),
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
        </RailFilters>
      }
    />
  );
}
