import { z } from "zod";

import { CONSENT_NODE_TYPE } from "./consent-node.ts";

/**
 * QCMS-owned, because no vendored control carries three texts: the vendored `Checkbox`
 * has a label and no description, and a vendored `CheckboxGroup` would be
 * indistinguishable from a `multiChoice` (ADR-22, ADR-36).
 */
export const ConsentSchema = z.object({
  type: z.literal(CONSENT_NODE_TYPE),
  props: z
    .object({
      /** Names the group. */
      label: z.string(),
      /** Describes the group; a long notice belongs in step content instead. */
      description: z.string().optional(),
      name: z.string().optional(),
      isRequired: z.boolean().optional(),
      isDisabled: z.boolean().optional(),
      isReadOnly: z.boolean().optional(),
      /** Labels the one checkbox: the agreement itself. */
      yesLabel: z.string(),
    })
    .strict(),
});

export type ConsentNode = z.infer<typeof ConsentSchema>;
