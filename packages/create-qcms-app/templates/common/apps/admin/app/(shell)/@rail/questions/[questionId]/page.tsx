import { QuestionNavigator } from "@/components/questions/question-navigator";
import { RailCrumbsOnly, RailFrame } from "@/components/rail-frame";
import { t } from "@/lib/i18n/en";
import { questionPanelState } from "@/lib/questions/panels";
import { selectVersion } from "@/lib/questions/version-rail";
import { appLocale } from "@/lib/server/config";
import { getQuestion } from "@/lib/server/questions";
import { requireAdminSession } from "@/lib/server/session";

/* The page and rail are separate trees, so both derive the selected version and panel from the same URL
   helpers. */
export default async function QuestionDetailRail({
  params,
  searchParams,
}: {
  readonly params: Promise<{ questionId: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireAdminSession();
  const { questionId } = await params;
  const detail = await getQuestion(session, questionId);
  if (!detail.ok) return <RailCrumbsOnly />;
  const query = await searchParams;
  const selected = selectVersion(detail.data.versions, query["v"]);
  if (selected === undefined) return <RailCrumbsOnly />;
  const { panels, panel } = questionPanelState(selected.definition, query, appLocale());

  return (
    <RailFrame
      subject={t("questions.title")}
      sections={
        <QuestionNavigator
          questionId={detail.data.questionId}
          versions={detail.data.versions}
          selected={selected.version}
          panels={panels}
          panel={panel}
        />
      }
    />
  );
}
