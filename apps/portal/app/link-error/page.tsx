import { MessageScreen } from "@/components/message-screen";
import { t, type MessageKey } from "@/lib/i18n/en";
import type { LinkErrorKind } from "@/lib/link-error";

interface ErrorCopy {
  readonly title: MessageKey;
  readonly body: MessageKey;
}

const INVALID: ErrorCopy = { title: "link.invalid.title", body: "link.invalid.body" };

const KIND_KEYS: Readonly<Record<LinkErrorKind, ErrorCopy>> = {
  expired: { title: "link.expired.title", body: "link.expired.body" },
  consumed: { title: "link.consumed.title", body: "link.consumed.body" },
  revoked: { title: "link.revoked.title", body: "link.revoked.body" },
  invalid: INVALID,
  closed: { title: "formClosed.title", body: "formClosed.body" },
  challenge: { title: "link.challenge.title", body: "link.challenge.body" },
  unavailable: { title: "link.unavailable.title", body: "link.unavailable.body" },
};

function copyFor(kind: string | string[] | undefined): ErrorCopy {
  if (typeof kind !== "string") return INVALID;
  return Object.hasOwn(KIND_KEYS, kind) ? (KIND_KEYS[kind as LinkErrorKind] ?? INVALID) : INVALID;
}

export default async function LinkErrorPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { kind } = await searchParams;
  const key = copyFor(kind);
  return <MessageScreen tone="error" title={t(key.title)} body={t(key.body)} />;
}
