import { QuestionsAreaRail } from "@/components/area-rails";
import { requireAdminSession } from "@/lib/server/session";

export default async function NewQuestionRailSlot() {
  await requireAdminSession();
  return <QuestionsAreaRail />;
}
