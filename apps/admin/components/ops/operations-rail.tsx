import { RailFrame, RailTree } from "@/components/rail-frame";
import { t } from "@/lib/i18n/en";
import { operationsRailItems, type OperationsRailCurrent } from "@/lib/shell/area-rails";

/**
 * The one rail every Operations screen carries. Inside one form it is the same rail with the Forms
 * row marked: the forms table is the picker, so no form has a row of its own.
 */
export function OperationsRail({
  current,
  showQueues,
  form,
}: {
  readonly current: OperationsRailCurrent;
  readonly showQueues: boolean;
  /** The served form's name, for the breadcrumb. */
  readonly form?: string;
}) {
  return (
    <RailFrame
      subject={t("shell.mode.operations.name")}
      testId="qcms-operations-rail"
      {...(form === undefined ? {} : { crumbs: { form } })}
      sections={<RailTree items={operationsRailItems(current, showQueues)} />}
    />
  );
}
