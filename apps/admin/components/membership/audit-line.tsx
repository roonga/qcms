import { Fragment, type ReactNode } from "react";

import { OperatorDateTime } from "@/components/operator-time";
import type { Sentence } from "@/lib/membership/audit-sentence";

/** One audit row: the time in the muted ground, then the act as a sentence that wraps. */
export function AuditLine({
  occurredAt,
  sentence,
  tag,
  ...data
}: {
  readonly occurredAt: string;
  readonly sentence: Sentence;
  readonly tag?: ReactNode;
  readonly [attribute: `data-${string}`]: string | undefined;
}) {
  return (
    <li className="qcms-auditline" {...data}>
      <span className="qcms-auditline__time">
        <OperatorDateTime iso={occurredAt} />
      </span>
      <span className="qcms-auditline__act">
        {sentence.map((part, index) =>
          part.strong === true ? (
            <strong key={index}>{part.text}</strong>
          ) : (
            <Fragment key={index}>{part.text}</Fragment>
          ),
        )}
        {"."}
        {tag !== undefined && <> {tag}</>}
      </span>
    </li>
  );
}
