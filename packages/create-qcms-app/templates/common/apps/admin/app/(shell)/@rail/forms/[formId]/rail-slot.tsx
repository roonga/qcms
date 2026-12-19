import { FormRailSections, type FormRailStep } from "@/components/forms/form-rail-sections";
import { RailCrumbsOnly, RailFrame } from "@/components/rail-frame";
import { RememberWorkspace } from "@/components/shell/shell-chrome";
import { formIssueCount, stepIssueCounts } from "@/lib/forms/issues";
import { isDraftGroup } from "@/lib/forms/types";
import { t } from "@/lib/i18n/en";
import { textOf } from "@/lib/questions/definition";
import { secureCookies } from "@/lib/server/config";
import { formTitleSubject } from "@/lib/server/form-title";
import { formVerdict } from "@/lib/server/form-verdict";
import { getForm } from "@/lib/server/forms";
import { requireAdminSession } from "@/lib/server/session";

export async function FormRailSlot({ params }: { readonly params: Promise<{ formId: string }> }) {
  const session = await requireAdminSession();
  const { formId } = await params;
  const detail = await getForm(session, formId);
  if (!detail.ok) return <RailCrumbsOnly />;
  const draft = detail.data.draft;
  const issues = draft === null ? [] : ((await formVerdict(session, formId, draft))?.issues ?? []);
  const counts = draft === null ? new Map<string, number>() : stepIssueCounts(issues, draft);
  const steps: readonly FormRailStep[] = (draft?.steps ?? []).map((step) => ({
    stepId: step.stepId,
    title: textOf(step.title) === "" ? t("forms.steps.untitled") : textOf(step.title),
    issueCount: counts.get(step.stepId) ?? 0,
    groups: step.items.filter(isDraftGroup).map((group) => ({
      groupId: group.groupId,
      label: textOf(group.label) === "" ? t("forms.group.untitled") : textOf(group.label),
    })),
  }));
  return (
    <>
      <RememberWorkspace workspaceId={detail.data.workspaceId} secureCookies={secureCookies()} />
      <RailFrame
        subject={t("forms.title")}
        crumbs={{ form: await formTitleSubject(formId) }}
        sections={
          <FormRailSections
            formId={formId}
            steps={steps}
            formIssueCount={draft === null ? 0 : formIssueCount(issues, draft)}
          />
        }
      />
    </>
  );
}
