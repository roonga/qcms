import { OperationsRail } from "@/components/ops/operations-rail";
import { navigableCapabilities, shellAccess } from "@/lib/server/shell";
import { requireAdminSession } from "@/lib/server/session";
import type { OperationsRailCurrent } from "@/lib/shell/area-rails";

/**
 * The one rail every Operations screen carries. Inside one form the Forms row is current: the
 * forms table is the picker, which is why a form's own screens are tabs rather than rows.
 */
export async function OperationsAreaRail({
  current = "forms",
  form,
}: {
  readonly current?: OperationsRailCurrent;
  readonly form?: string;
}) {
  const session = await requireAdminSession();
  const access = await shellAccess(session);
  return (
    <OperationsRail
      current={current}
      showQueues={navigableCapabilities(access).siteConfiguration}
      {...(form === undefined ? {} : { form })}
    />
  );
}
