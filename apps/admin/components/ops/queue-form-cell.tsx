import Link from "next/link";

import { EntityId } from "@/components/entity-id";
import { queueFormName, type QueueFormNames } from "@/lib/ops/queue-forms";

/** A global queue row's form: its name when the caller may read the form, else its id. */
export function QueueFormCell({
  names,
  formId,
  href,
}: {
  readonly names: QueueFormNames;
  readonly formId: string;
  /** Where the name links to; an unreadable form has no name, so it gets no link. */
  readonly href?: string;
}) {
  const name = queueFormName(names, formId);
  if (name === undefined) return <EntityId kind="form" value={formId} />;
  if (href !== undefined) {
    return (
      <Link
        className="qcms-text-link"
        href={href}
        data-testid="qcms-queue-form"
        data-form-id={formId}
      >
        {name}
      </Link>
    );
  }
  return (
    <span data-testid="qcms-queue-form" data-form-id={formId}>
      {name}
    </span>
  );
}
