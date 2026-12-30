import { localeName } from "../agent/card-copy.ts";
import { shortNameFrom } from "../short-name.ts";

import { formIdFromSlug } from "./draft.ts";

/** The longest short name the title fills in; an author may type a longer one. */
export const GENERATED_SHORT_NAME_MAX_LENGTH = 48;

/** The short name field's value, and whether it still follows the title. */
export interface ShortNameState {
  readonly value: string;
  readonly follows: boolean;
}

/** The short name a title gives, or "" when the title holds no Latin letter or digit. */
export function shortNameForTitle(title: string): string {
  const generated = shortNameFrom(title, GENERATED_SHORT_NAME_MAX_LENGTH);
  return formIdFromSlug(generated) === "" ? "" : generated;
}

/** A returned submission follows its title again only if its short name is what the title gives. */
export function startShortName(title: string, submitted?: string): ShortNameState {
  if (submitted === undefined) return { value: shortNameForTitle(title), follows: true };
  return {
    value: submitted,
    follows: submitted === "" || submitted === shortNameForTitle(title),
  };
}

export function titleChanged(state: ShortNameState, title: string): ShortNameState {
  return state.follows ? { value: shortNameForTitle(title), follows: true } : state;
}

/* A cleared field follows the title again from the next title change, so clearing it to type
   another name does not refill it under the author. */
export function shortNameEdited(value: string): ShortNameState {
  return { value, follows: value === "" };
}

export type NewFormField = "slug" | "defaultLocale";

const FIELD_OF_CODE: Readonly<Record<string, NewFormField>> = {
  FORM_SLUG_TAKEN: "slug",
  FORM_ID_TAKEN: "slug",
  INVALID_FORM_ID: "slug",
  INVALID_DEFAULT_LOCALE: "defaultLocale",
};

/** The field a create refusal belongs to, or undefined for one the whole form shows. */
export function newFormFieldOf(code: string | undefined): NewFormField | undefined {
  return code === undefined ? undefined : FIELD_OF_CODE[code];
}

/** The language a code names, only for a code already written the way the API stores it. */
export function languageNameOf(code: string): string | undefined {
  try {
    if (Intl.getCanonicalLocales(code)[0] !== code) return undefined;
  } catch {
    return undefined;
  }
  return localeName(code);
}
