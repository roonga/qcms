// A row's `capabilities` are the cells the API decided for that form and environment, so
// the links below are the policy's answer and never a role name read on this side.

import { t } from "../i18n/en.ts";

import type { OperationsFormRow } from "./operations-forms.ts";

/** The contexts a form has under Operations, in the order its tabs offer them. */
export const FORM_OPERATIONAL_CONTEXTS = [
  "responses",
  "links",
  "webhooks",
  "availability",
  "erase",
] as const;
export type FormContext = (typeof FORM_OPERATIONAL_CONTEXTS)[number];

/**
 * The cell that admits each context. Availability takes `form: read`, not the `form: close` its
 * acts carry, so a reader who may not change it still sees it. Erase is the act itself.
 */
const ADMITTING_CELL: Readonly<Record<FormContext, string>> = {
  responses: "response:read",
  links: "link:read",
  webhooks: "webhook:read",
  availability: "form:read",
  erase: "response:erase",
};

export interface FormContextLink {
  readonly context: FormContext;
  readonly href: string;
  readonly label: string;
}

/** Where one context lives. */
export function formContextHref(formId: string, context: FormContext): string {
  return `/operations/forms/${encodeURIComponent(formId)}/${context}`;
}

/** The context an address is on, or `undefined` where it is not one of a form's screens. */
export function formContextOf(pathname: string | null): FormContext | undefined {
  const segments = (pathname ?? "").split("/").filter((segment) => segment !== "");
  if (segments[0] !== "operations" || segments[1] !== "forms") return undefined;
  return FORM_OPERATIONAL_CONTEXTS.find((context) => context === segments[3]);
}

/** The contexts these cells admit, in {@link FORM_OPERATIONAL_CONTEXTS} order. */
export function heldFormContexts(capabilities: readonly string[]): readonly FormContext[] {
  const held = new Set(capabilities);
  return FORM_OPERATIONAL_CONTEXTS.filter((context) => held.has(ADMITTING_CELL[context]));
}

/** The tabs one form's screens offer: what these cells admit, plus the screen being served. */
export function offeredFormContexts(
  current: FormContext,
  held: readonly FormContext[],
): readonly FormContext[] {
  return FORM_OPERATIONAL_CONTEXTS.filter(
    (context) => context === current || held.includes(context),
  );
}

/** The contexts this row admits, in {@link FORM_OPERATIONAL_CONTEXTS} order. */
export function formContextLinks(row: OperationsFormRow): readonly FormContextLink[] {
  return heldFormContexts(row.capabilities).map((context) => ({
    context,
    href: formContextHref(row.formId, context),
    label: t(`forms.tab.${context}`),
  }));
}

/**
 * The context a row's name opens, or `undefined` when the caller may open none of them.
 *
 * An eraser without a viewer grant lands on the known-target Erase screen, which lists
 * nothing and asks for a session id.
 */
export function primaryFormContext(row: OperationsFormRow): FormContextLink | undefined {
  return formContextLinks(row)[0];
}
