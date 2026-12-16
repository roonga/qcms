import { EntryView } from "@/components/entry-view";
import { MessageScreen } from "@/components/message-screen";
import { t, type MessageKey } from "@/lib/i18n/en";
import { getSessionStatus } from "@/lib/server/api";
import { readFormSession } from "@/lib/server/session-cookie";

// A neutral invitation rather than form metadata: the API is internal and has no
// unauthenticated form-meta endpoint (R2).
const STATE_KEYS: Record<string, { title: MessageKey; body: MessageKey }> = {
  closed: { title: "formClosed.title", body: "formClosed.body" },
  notfound: { title: "formUnavailable.title", body: "formUnavailable.body" },
  error: { title: "formUnavailable.title", body: "formUnavailable.body" },
};

/**
 * The address of this browser's own open session on this form, or `undefined`. Asked of
 * the API with the held token, so a cookie the API would refuse offers nothing.
 */
async function resumableSession(formSlug: string): Promise<string | undefined> {
  const held = await readFormSession(formSlug);
  if (held === undefined) return undefined;
  try {
    const session = await getSessionStatus(held.sessionId, held.token);
    const open = session.status === "created" || session.status === "in_progress";
    if (!open || Date.parse(session.expiresAt) <= Date.now()) return undefined;
  } catch {
    return undefined;
  }
  return `/s/${encodeURIComponent(held.sessionId)}`;
}

export default async function AnonymousEntryPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ formSlug: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { formSlug } = await params;
  const { state } = await searchParams;

  const problem = typeof state === "string" ? STATE_KEYS[state] : undefined;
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
