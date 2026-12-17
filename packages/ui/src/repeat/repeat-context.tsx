import { createContext, useContext } from "react";

/**
 * The host behaviour a repeat node cannot carry. Without scripting none of it exists:
 * Add and Remove are `__qop` submit buttons, and 4.1.3 does not apply, since it scopes
 * out a message delivered via a change in context.
 */
export interface QcmsRepeatContextValue {
  readonly onAdd?: (groupId: string) => void;

  readonly onRemove?: (groupId: string, instanceId: string) => void;
  /**
   * A whole sentence, never a changing number, because 4.1.3's Understanding warns that
   * updating only the digit in "3 items" can announce just "three". Named by group, so
   * a step holding two announces beside the one that changed.
   */
  readonly status?: { readonly groupId: string; readonly message: string };

  readonly busyGroupId?: string;
  /**
   * An instance id, or a group's Add button id when a removal emptied the group.
   *
   * Without scripting it becomes `autofocus` rather than a fragment, because a 200
   * answering a POST leaves the browser on the POST's own URL. Never combine the two:
   * the flush algorithm skips `autofocus` when the document has a fragment target.
   */
  readonly autofocusId?: string;
  /**
   * Without scripting, the instance whose Remove asked to confirm: it renders the
   * question and a confirm and cancel pair in place of its Remove.
   */
  readonly pendingRemoveId?: string;
}

const EMPTY: QcmsRepeatContextValue = Object.freeze({});

export const QcmsRepeatContext = createContext<QcmsRepeatContextValue>(EMPTY);

/**
 * Unlike `useQcmsField` this does not throw without a provider: a group renders
 * correctly with no behaviour at all, as the no-JS path and a version view both do.
 */
export function useQcmsRepeat(): QcmsRepeatContextValue {
  return useContext(QcmsRepeatContext);
}
