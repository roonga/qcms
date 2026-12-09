import { RailCrumbsOnly } from "@/components/rail-frame";
import { requireAdminSession } from "@/lib/server/session";

/* Inside one question there is no rail: its versions and panels are a navigator in the screen. */
export default async function QuestionDetailRail() {
  await requireAdminSession();
  return <RailCrumbsOnly />;
}
