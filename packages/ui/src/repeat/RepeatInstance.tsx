import type { ReactNode } from "react";

import { RemoveControl } from "./RemoveControl.tsx";
import { useQcmsRepeat } from "./repeat-context.tsx";
import type { RepeatInstanceNode } from "./repeat.schema.ts";

/**
 * One live instance, as a `<fieldset>` whose `<legend>` holds the instance heading, so one element names the
 * fieldset and is reachable by heading navigation. `tabindex="-1"` and `id` are the focus mechanisms a roster
 * operation needs (no-JS uses `autofocus`, as a 200 answering a POST leaves the URL unchanged).
 */
export function RepeatInstance({
  groupId,
  instanceId,
  label,
  ordinal,
  headingAs,
  removeLabel,
  opToken,
  children,
}: NonNullable<RepeatInstanceNode["props"]> & { readonly children?: ReactNode }) {
  const { autofocusId } = useQcmsRepeat();
  const Heading = headingAs;

  return (
    <fieldset
      className="qcms-repeat__instance"
      data-qcms-instance={instanceId}
      data-qcms-repeat-group={groupId}
      data-qcms-ordinal={ordinal}
    >
      <legend className="qcms-repeat__legend">
        <Heading
          className="qcms-repeat__heading"
          id={instanceId}
          tabIndex={-1}
          autoFocus={autofocusId === instanceId}
        >
          {label}
        </Heading>
      </legend>
      <div className="qcms-repeat__fields">{children}</div>
      {removeLabel === undefined ? null : (
        <div className="qcms-repeat__actions">
          <RemoveControl
            groupId={groupId}
            instanceId={instanceId}
            instanceLabel={label}
            removeLabel={removeLabel}
            opToken={opToken}
          />
        </div>
      )}
    </fieldset>
  );
}
