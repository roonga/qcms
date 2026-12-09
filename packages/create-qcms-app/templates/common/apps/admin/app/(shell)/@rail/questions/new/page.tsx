import { RailCrumbsOnly } from "@/components/rail-frame";
import { requireAdminSession } from "@/lib/server/session";

export default async function NewQuestionRailSlot() {
  await requireAdminSession();
  return <RailCrumbsOnly />;
}
