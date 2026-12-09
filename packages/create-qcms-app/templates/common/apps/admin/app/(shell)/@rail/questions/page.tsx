import { QuestionsAreaRail } from "@/components/area-rails";
import { QuestionsListFilters } from "@/components/questions/questions-list-filters";
import { readQuestionListFilters } from "@/lib/questions/list-filters";
import { requireAdminSession } from "@/lib/server/session";

export default async function QuestionsListRailSlot({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminSession();
  return (
    <QuestionsAreaRail
      filters={<QuestionsListFilters filters={readQuestionListFilters(await searchParams)} />}
    />
  );
}
