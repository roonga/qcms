import { tPlural } from "../i18n/en.ts";

/** What the Forms area calls a form: its title, else its slug. */
export function formDisplayName(title: string, slug: string): string {
  const named = title.trim();
  return named === "" ? slug : named;
}

export function issueCountLabel(count: number): string {
  return tPlural("forms.steps.issuesOne", "forms.steps.issues", count);
}
