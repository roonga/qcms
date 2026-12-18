import type { Metadata } from "next";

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

// A map, so a query string naming something on the prototype reads as the unknown kind
// it is. The record above it is what keeps the kinds exhaustive.
const COPY: ReadonlyMap<string, ErrorCopy> = new Map(Object.entries(KIND_KEYS));

function copyFor(kind: string | string[] | undefined): ErrorCopy {
  return (typeof kind === "string" ? COPY.get(kind) : undefined) ?? INVALID;
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({
  searchParams,
}: {
  readonly searchParams: SearchParams;
}): Promise<Metadata> {
  const { kind } = await searchParams;
  return { title: t(copyFor(kind).title) };
}

export default async function LinkErrorPage({
  searchParams,
}: {
  readonly searchParams: SearchParams;
}) {
  const { kind } = await searchParams;
  const key = copyFor(kind);
  return <MessageScreen tone="error" title={t(key.title)} body={t(key.body)} />;
}
