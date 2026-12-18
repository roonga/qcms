import { EntryView } from "@/components/entry-view";
import { t } from "@/lib/i18n/en";
import { currentBasePath } from "@/lib/server/environment";
import { resumableLinkSession } from "@/lib/server/resumable-session";

/**
 * A reusable link opened again in a browser holding the session it started. The link token
 * is in this page's address, so it mounts no challenge widget or third-party script (SEC-9).
 */
export default async function LinkChoicePage({
  params,
}: {
  readonly params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const basePath = await currentBasePath();
  const resume = await resumableLinkSession(token);
  return (
    <EntryView
      title={t(resume === undefined ? "entry.title" : "linkChoice.title")}
      startAction={`${basePath}/l/${encodeURIComponent(token)}/start-again`}
      continueHref={resume === undefined ? undefined : `${basePath}${resume}`}
      challenge={false}
    />
  );
}
