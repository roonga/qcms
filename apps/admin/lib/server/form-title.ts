import { formDisplayName } from "../forms/subtree-rail.ts";
import type { FormDetail } from "../forms/types.ts";
import { textOf } from "../questions/definition.ts";

import { getForm } from "./forms.ts";
import { requireAdminSession } from "./session.ts";

/** Name a form screen's tab from the form read that screen already makes: React cache shares one read across metadata, page and rail, so the name costs no upstream call. A refused read leaves the route id. */

async function readForm(formId: string): Promise<FormDetail | undefined> {
  const detail = await getForm(await requireAdminSession(), formId);
  return detail.ok ? detail.data : undefined;
}

/** What the Forms area calls a form: its draft title, else its slug, as its rail and trail do. */
export async function formTitleSubject(formId: string): Promise<string> {
  const form = await readForm(formId);
  if (form === undefined) return formId;
  return formDisplayName(textOf(form.draft?.title ?? undefined, form.defaultLocale), form.slug);
}

/** What Operations calls a form: its slug, as its own rail and trail do. */
export async function operationsTitleSubject(formId: string): Promise<string> {
  return (await readForm(formId))?.slug ?? formId;
}
