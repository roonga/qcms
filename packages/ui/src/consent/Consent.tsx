import { Checkbox } from "../components/a2ui/checkbox/index.ts";
import { useQcmsField, useQcmsNativeSubmit } from "../field-context.tsx";

import { CONSENT_TRUE_VALUE } from "./consent-node.ts";
import type { ConsentNode } from "./consent.schema.ts";

/**
 * Three texts, three places (ADR-36): the question's `label` is the `<legend>` that names
 * the group, `description` is the group's own `aria-describedby`, and `yesLabel` labels
 * the one checkbox, which also carries the required state and the error.
 */
export function Consent({
  label,
  description,
  name,
  isRequired,
  isDisabled,
  isReadOnly,
  yesLabel,
}: Readonly<NonNullable<ConsentNode["props"]>>) {
  const field = useQcmsField(name);
  const native = useQcmsNativeSubmit();
  // Never pre-ticked: the box reflects what the server holds and nothing else.
  const ticked = field.value === true;
  const descriptionId = description === undefined ? undefined : `${name ?? "qcms"}-consent-note`;

  const stateProps = native
    ? { defaultSelected: ticked }
    : {
        isSelected: ticked,
        // Unticking is a clear, which the host posts as a retraction (ADR-33); the
        // change is the commit moment for a boolean (ADR-31).
        onChange: (selected: boolean) => {
          field.setValue(selected ? true : undefined);
        },
      };

  return (
    <fieldset className="qcms-consent" aria-describedby={descriptionId}>
      <legend className="qcms-consent__legend">
        {label}
        {isRequired === true && (
          <span aria-hidden="true" className="qcms-consent__required">
            {" "}
            *
          </span>
        )}
      </legend>
      {description !== undefined && (
        <p id={descriptionId} className="qcms-consent__description">
          {description}
        </p>
      )}
      <Checkbox
        label={yesLabel}
        name={name}
        value={CONSENT_TRUE_VALUE}
        isRequired={isRequired}
        isDisabled={isDisabled}
        isReadOnly={isReadOnly}
        isInvalid={field.error != null}
        errorMessage={field.error}
        {...stateProps}
      />
    </fieldset>
  );
}
