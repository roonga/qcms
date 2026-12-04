import { FormsAreaRail } from "@/components/area-rails";
import { requireAdminSession } from "@/lib/server/session";

export default async function FormsListRailSlot() {
  await requireAdminSession();
  return <FormsAreaRail />;
}
