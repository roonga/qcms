import { FormsAreaRail } from "@/components/area-rails";
import { FormsListFilters } from "@/components/forms/forms-list-filters";
import { readFormListFilters } from "@/lib/forms/list-filters";
import { requireAdminSession } from "@/lib/server/session";

export default async function FormsListRailSlot({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminSession();
  return (
    <FormsAreaRail
      filters={<FormsListFilters filters={readFormListFilters(await searchParams)} />}
    />
  );
}
