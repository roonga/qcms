import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { Alert } from "@/components/kit";
import { BuilderPreview } from "@/components/forms/builder-preview";
import { DraftPreview } from "@/components/forms/draft-preview";
import { FormPageHeader } from "@/components/forms/form-page-header";
import { builderHrefFor } from "@/lib/server/builder-entry";
import { t } from "@/lib/i18n/en";
import { formSectionName, pageMetadata } from "@/lib/page-title";
import { formTitleSubject } from "@/lib/server/form-title";
import { APPEARANCE_PANE_COOKIE, parseAppearancePane } from "@/lib/forms/appearance-pane";
import { builderFormName, mayBuildForm } from "@/lib/forms/build-access";
import { themeDeriveEnabled } from "@/lib/server/agent";
import { faceOptions, shippedThemeOptions } from "@/lib/server/appearance-options";
import { previewPortalBrand, previewPortalTheme, secureCookies } from "@/lib/server/config";
import { listWorkspaceThemes, themeOption } from "@/lib/server/themes";
import { getForm } from "@/lib/server/forms";
import { requireAdminSession } from "@/lib/server/session";

import {
  createWorkspaceThemeAction,
  deriveWorkspaceThemeAction,
  previewDraftAction,
  saveAppearanceAction,
  themePaletteAction,
  uploadFormLogoAction,
} from "../../actions";

import "../build/preview-fonts.css";

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<{ formId: string }>;
}): Promise<Metadata> {
  const { formId } = await params;
  return pageMetadata(formSectionName("preview", await formTitleSubject(formId)));
}

/* Preview the stored draft: it is the same definition publishing would freeze. */
export default async function FormPreviewPage({
  params,
}: {
  readonly params: Promise<{ formId: string }>;
}) {
  const session = await requireAdminSession();
  const { formId } = await params;
  const detail = await getForm(session, formId);

  if (!detail.ok) {
    if (detail.code === "FORM_NOT_FOUND" || detail.code === "INVALID_FORM_ID") notFound();
    return <Alert variant="error">{detail.message}</Alert>;
  }
  const form = detail.data;
  const themed = form.draft !== null && mayBuildForm(form);
  /* A refused themes read leaves the shipped themes, which every workspace may use anyway. */
  const saved = themed ? await listWorkspaceThemes(session, form.workspaceId) : undefined;
  const themes = [
    ...shippedThemeOptions(),
    ...(saved?.ok === true ? saved.data.themes.map(themeOption) : []),
  ];
  const pane = themed
    ? {
        setting: parseAppearancePane((await cookies()).get(APPEARANCE_PANE_COOKIE)?.value),
        secureCookies: secureCookies(),
      }
    : undefined;

  return (
    <div className="flex flex-col gap-6">
      <FormPageHeader
        builderHref={builderHrefFor(form)}
        formId={form.formId}
        section="preview"
        form={form}
      />
      {form.draft === null && (
        <p className="text-sm text-(--color-text-muted)">{t("forms.preview.noSteps")}</p>
      )}
      {form.draft !== null && pane !== undefined && (
        <div className="qcms-editor-preview" data-testid="qcms-editor-preview">
          <BuilderPreview
            formId={form.formId}
            formName={builderFormName(form)}
            draft={form.draft}
            appearancePane={pane}
            source={{
              draft: form.draft,
              preview: previewDraftAction.bind(null, form.formId),
              defaultTheme: previewPortalTheme(),
              appearance: form.appearance ?? null,
              brand: previewPortalBrand(),
              themes,
              faces: faceOptions(),
              appearanceLocked: form.appearanceLocked === true,
              deriveEnabled: themeDeriveEnabled(),
              saveAppearance: saveAppearanceAction.bind(null, form.formId),
              deriveTheme: deriveWorkspaceThemeAction.bind(null, form.workspaceId),
              themePalette: themePaletteAction.bind(null, form.workspaceId),
              uploadLogo: uploadFormLogoAction.bind(null, form.workspaceId),
              createTheme: createWorkspaceThemeAction.bind(null, form.workspaceId),
            }}
          />
        </div>
      )}
      {form.draft !== null && pane === undefined && (
        <DraftPreview
          draft={form.draft}
          preview={previewDraftAction.bind(null, form.formId)}
          defaultTheme={previewPortalTheme()}
        />
      )}
    </div>
  );
}
