import { RailFrame, RailTree } from "@/components/rail-frame";
import { t } from "@/lib/i18n/en";

/** The Questions area rail: the one screen the area has, marked on every screen of the area. */
export function QuestionsAreaRail() {
  return (
    <RailFrame
      subject={t("questions.title")}
      testId="qcms-questions-rail"
      sections={
        <RailTree
          items={[
            {
              key: "section:questions",
              href: "/questions",
              label: t("rail.allQuestions"),
              current: true,
            },
          ]}
        />
      }
    />
  );
}

/** The Forms area rail. A form's own screens are reached from the list, not from rows of their own. */
export function FormsAreaRail() {
  return (
    <RailFrame
      subject={t("forms.title")}
      testId="qcms-forms-rail"
      sections={
        <RailTree
          items={[
            { key: "section:forms", href: "/forms", label: t("rail.allForms"), current: true },
          ]}
        />
      }
    />
  );
}
