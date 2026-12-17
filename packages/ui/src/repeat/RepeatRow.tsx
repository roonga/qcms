import type { ReactNode } from "react";

import { RemoveControl } from "./RemoveControl.tsx";
import { useQcmsRepeat } from "./repeat-context.tsx";
import type { RepeatRowNode } from "./repeat-table.schema.ts";

/**
 * One live instance as a table row. The `<th scope="row">` carries the focus handle, landing by `autofocus`
 * without scripting, since a 200 answering a POST leaves the URL unchanged. A `<th>` rather than a `<td>`:
 * `scope="row"` associates every cell with it (1.3.1) and becomes the card's heading on reflow.
 */
export function RepeatRow({
  groupId,
  instanceId,
  label,
  ordinal,
  removeLabel,
  opToken,
  children,
}: NonNullable<RepeatRowNode["props"]> & { readonly children?: ReactNode }) {
  const { autofocusId } = useQcmsRepeat();

  return (
    <tr
      className="qcms-repeat-table__row"
      data-qcms-instance={instanceId}
      data-qcms-repeat-group={groupId}
      data-qcms-ordinal={ordinal}
    >
      <th
        scope="row"
        className="qcms-repeat-table__rowhead"
        id={instanceId}
        tabIndex={-1}
        autoFocus={autofocusId === instanceId}
      >
        {label}
      </th>
      {children}
      {removeLabel === undefined ? null : (
        <td className="qcms-repeat-table__actions">
          <RemoveControl
            groupId={groupId}
            instanceId={instanceId}
            instanceLabel={label}
            removeLabel={removeLabel}
            opToken={opToken}
          />
        </td>
      )}
    </tr>
  );
}
