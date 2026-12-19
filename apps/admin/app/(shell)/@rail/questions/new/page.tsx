import { QuestionPanelJumpList } from "@/components/questions/question-panel-rows";
import { RailFrame } from "@/components/rail-frame";
import { t } from "@/lib/i18n/en";
import { blankDefinition } from "@/lib/questions/definition";
import { questionPanels } from "@/lib/questions/panels";
import { appLocale } from "@/lib/server/config";
import { requireAdminSession } from "@/lib/server/session";

export default async function NewQuestionRailSlot() {
  await requireAdminSession();
  return (
    <RailFrame
      subject={t("questions.title")}
      sections={
        <QuestionPanelJumpList
          panels={questionPanels(blankDefinition("shortText", ""), { locale: appLocale() })}
        />
      }
    />
  );
}
