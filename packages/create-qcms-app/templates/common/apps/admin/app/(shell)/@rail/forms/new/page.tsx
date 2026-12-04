import { FormsAreaRail } from "@/components/area-rails";
import { requireAdminSession } from "@/lib/server/session";

export default async function NewFormRail() {
  await requireAdminSession();
  return <FormsAreaRail />;
}
