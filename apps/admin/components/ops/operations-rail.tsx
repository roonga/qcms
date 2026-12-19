import { RailFrame, RailTree } from "@/components/rail-frame";
import type { RailIconName } from "@/components/rail-icon";
import { t } from "@/lib/i18n/en";
import { operationsRailItems, type OperationsRailCurrent } from "@/lib/shell/area-rails";

const ICONS: Record<string, RailIconName> = {
  "section:forms": "files",
  "queue:delivery-failures": "alert",
  "queue:erasure-log": "trash",
};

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
  const items = operationsRailItems(current, showQueues).map((item) => {
    const icon = ICONS[item.key];
    return icon === undefined ? item : { ...item, icon };
  });
  const screens = items.filter((item) => !item.key.startsWith("queue:"));
  const queues = items.filter((item) => item.key.startsWith("queue:"));
  return (
    <RailFrame
      subject={t("shell.mode.operations.name")}
      testId="qcms-operations-rail"
      {...(form === undefined ? {} : { crumbs: { form } })}
      sections={
        <>
          <RailTree heading={t("shell.mode.operations.name")} items={screens} />
          {queues.length > 0 && <RailTree heading={t("operations.rail.queues")} items={queues} />}
        </>
      }
    />
  );
}
