import type { Metadata } from "next";

import { EntryView } from "@/components/entry-view";
import { MessageScreen } from "@/components/message-screen";
import { t, type MessageKey } from "@/lib/i18n/en";
import { resumableSession } from "@/lib/server/resumable-session";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// A neutral invitation rather than form metadata: the API is internal and has no
// unauthenticated form-meta endpoint (R2). A map, so a query naming something on the
// prototype reads as no state at all.
const STATE_KEYS: ReadonlyMap<string, { title: MessageKey; body: MessageKey }> = new Map([
  ["closed", { title: "formClosed.title", body: "formClosed.body" }],
  ["notfound", { title: "formUnavailable.title", body: "formUnavailable.body" }],
  ["error", { title: "formUnavailable.title", body: "formUnavailable.body" }],
]);

async function problemOf(searchParams: SearchParams) {
  const { state } = await searchParams;
  return typeof state === "string" ? STATE_KEYS.get(state) : undefined;
}

/** The invitation keeps the brand's title: there is no form metadata to name (R2). */
export async function generateMetadata({
  searchParams,
}: {
  readonly searchParams: SearchParams;
}): Promise<Metadata> {
  const problem = await problemOf(searchParams);
  return problem === undefined ? {} : { title: t(problem.title) };
}

export default async function AnonymousEntryPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ formSlug: string }>;
  readonly searchParams: SearchParams;
}) {
  const { formSlug } = await params;
  const problem = await problemOf(searchParams);
  if (problem !== undefined) {
    return <MessageScreen tone="neutral" title={t(problem.title)} body={t(problem.body)} />;
  }

  return (
    <EntryView
      title={t("entry.title")}
      startAction={`/f/${formSlug}/start`}
      continueHref={await resumableSession(formSlug)}
    />
  );
}
