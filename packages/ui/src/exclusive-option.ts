import { z } from "zod";

import { qcmsPropOf, withQcmsProps } from "./qcms-props.ts";

/** The name the ADR-46 standalone-option marker travels under on a compiled group. */
export const EXCLUSIVE_OPTION_PROP = "exclusive";

/** The ADR-46 `exclusive` prop: the one option of the group that stands alone. */
export const ExclusiveOptionSchema = z.object({ optionId: z.string().min(1) }).strict();

export type ExclusiveOption = z.infer<typeof ExclusiveOptionSchema>;

/** The `exclusive` prop of a compiled group node, or `undefined`. */
export function exclusiveOptionOf(props: unknown): ExclusiveOption | undefined {
  return qcmsPropOf(props, EXCLUSIVE_OPTION_PROP, ExclusiveOptionSchema);
}

/** Wraps a vendored group schema so it also accepts the `exclusive` prop. */
export function withExclusiveOption(vendored: z.ZodType): z.ZodType<unknown> {
  return withQcmsProps(vendored, { [EXCLUSIVE_OPTION_PROP]: ExclusiveOptionSchema });
}

/**
 * The group's next selection once the standalone option has had its say: ticking it
 * clears the others, and ticking any other clears it. Pure, so each direction is one
 * test rather than a rendered interaction.
 */
export function applyExclusiveSelection(
  previous: readonly string[],
  next: readonly string[],
  exclusiveOptionId: string | undefined,
): readonly string[] {
  if (exclusiveOptionId === undefined || !next.includes(exclusiveOptionId)) return next;
  if (!previous.includes(exclusiveOptionId)) return [exclusiveOptionId];
  return next.filter((value) => value !== exclusiveOptionId);
}
