import { useState } from "react";
import { Button, Dialog, Heading, Modal, ModalOverlay } from "react-aria-components";

import { useQcmsMessages, useQcmsNativeSubmit, useQcmsValues } from "../field-context.tsx";
import { withLabel } from "../renderer-messages.ts";
import { useQcmsRepeat } from "./repeat-context.tsx";
import {
  instanceHoldsAnswers,
  removeButtonId,
  removeCancelId,
  ROSTER_OP_FIELD,
  rosterOpValue,
} from "./repeat-node.ts";

export interface RemoveControlProps {
  readonly groupId: string;
  readonly instanceId: string;
  /** The resolved instance label the confirmation names. */
  readonly instanceLabel: string;
  readonly removeLabel: string;
  readonly opToken?: string | undefined;
}

/**
 * An instance's Remove. One holding answers asks first: an `alertdialog` with scripting, a
 * server round trip without it. Every no-JS press carries `formnovalidate`, safe because
 * none of them writes an answer (ADR-43).
 */
export function RemoveControl({
  groupId,
  instanceId,
  instanceLabel,
  removeLabel,
  opToken,
}: RemoveControlProps) {
  const native = useQcmsNativeSubmit();
  const values = useQcmsValues();
  const messages = useQcmsMessages();
  const { onRemove, busyGroupId, autofocusId, pendingRemoveId } = useQcmsRepeat();
  const [asking, setAsking] = useState(false);
  const prompt = withLabel(messages.repeatRemoveConfirm, instanceLabel);
  const token = opToken ?? "";

  if (native && pendingRemoveId === instanceId) {
    const promptId = `qcms-repeat-confirm-${instanceId}`;
    return (
      <div
        role="group"
        aria-labelledby={promptId}
        className="qcms-repeat__confirm"
        data-qcms-repeat-confirm={instanceId}
      >
        <p id={promptId} className="qcms-repeat__confirm-prompt">
          {prompt}
        </p>
        <div className="qcms-repeat__confirm-actions">
          <button
            type="submit"
            name={ROSTER_OP_FIELD}
            value={rosterOpValue({ op: "remove", groupId, instanceId, token, stage: "cancel" })}
            formNoValidate
            id={removeCancelId(instanceId)}
            autoFocus={autofocusId === removeCancelId(instanceId)}
            className="qcms-repeat__button"
            data-qcms-repeat-action="cancel-remove"
          >
            {messages.repeatRemoveCancel}
          </button>
          <button
            type="submit"
            name={ROSTER_OP_FIELD}
            value={rosterOpValue({ op: "remove", groupId, instanceId, token, stage: "confirm" })}
            formNoValidate
            className="qcms-repeat__button qcms-repeat__button--danger"
            data-qcms-repeat-action="confirm-remove"
          >
            {messages.repeatRemoveConfirmAction}
          </button>
        </div>
      </div>
    );
  }

  if (native) {
    return (
      <button
        type="submit"
        name={ROSTER_OP_FIELD}
        value={rosterOpValue({ op: "remove", groupId, instanceId, token })}
        formNoValidate
        id={removeButtonId(instanceId)}
        autoFocus={autofocusId === removeButtonId(instanceId)}
        className="qcms-repeat__button"
        data-qcms-repeat-action="remove"
      >
        {removeLabel}
      </button>
    );
  }

  const remove = (): void => {
    onRemove?.(groupId, instanceId);
  };
  return (
    <>
      <button
        type="button"
        id={removeButtonId(instanceId)}
        className="qcms-repeat__button"
        data-qcms-repeat-action="remove"
        disabled={busyGroupId === groupId || onRemove === undefined}
        onClick={() => {
          if (instanceHoldsAnswers(values, instanceId)) setAsking(true);
          else remove();
        }}
      >
        {removeLabel}
      </button>
      <ModalOverlay isOpen={asking} onOpenChange={setAsking} className="qcms-dialog__overlay">
        <Modal className="qcms-dialog__modal">
          <Dialog role="alertdialog" className="qcms-dialog">
            {({ close }) => (
              <>
                <Heading slot="title" level={2} className="qcms-dialog__title">
                  {prompt}
                </Heading>
                <div className="qcms-dialog__actions">
                  <Button
                    autoFocus
                    className="qcms-repeat__button"
                    data-qcms-repeat-action="cancel-remove"
                    onPress={close}
                  >
                    {messages.repeatRemoveCancel}
                  </Button>
                  <Button
                    className="qcms-repeat__button qcms-repeat__button--danger"
                    data-qcms-repeat-action="confirm-remove"
                    onPress={() => {
                      close();
                      remove();
                    }}
                  >
                    {messages.repeatRemoveConfirmAction}
                  </Button>
                </div>
              </>
            )}
          </Dialog>
        </Modal>
      </ModalOverlay>
    </>
  );
}
