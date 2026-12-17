import { EntryView } from "@/components/entry-view";
import { t } from "@/lib/i18n/en";
import { linkKey } from "@/lib/server/cookie-options";
import { currentBasePath } from "@/lib/server/environment";
import { readLinkSession } from "@/lib/server/session-cookie";

/**
 * A reusable link opened again in a browser holding the session it started. The session is
 * named only by the cookie this link wrote, so the address carries nothing new.
 */
export default async function LinkChoicePage({
  params,
}: {
  readonly params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const basePath = await currentBasePath();
  const held = await readLinkSession(await linkKey(token));
  return (
    <EntryView
      title={t("linkChoice.title")}
      startAction={`${basePath}/l/${encodeURIComponent(token)}/start-again`}
      continueHref={
        held === undefined ? undefined : `${basePath}/s/${encodeURIComponent(held.sessionId)}`
      }
    />
  );
}
