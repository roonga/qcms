import { parseDate } from "@internationalized/date";
import { z } from "zod";

import { qcmsPropOf, withQcmsProps } from "./qcms-props.ts";

/** The name a date question's relative bounds travel under on a compiled control. */
export const DATE_BOUNDS_PROP = "dateBounds";

/**
 * The relative arm of the kernel's `DateBound` (ADR-45). The shape restates the
 * kernel's rather than importing it, so the client bundle stays kernel-free; the
 * golden corpus proves the two agree.
 */
const RelativeDateBoundSchema = z
  .object({
    relativeTo: z.literal("today"),
    offset: z
      .object({ unit: z.enum(["days", "months", "years"]), amount: z.number().int() })
      .strict()
      .optional(),
  })
  .strict();

export type RelativeDateBound = z.infer<typeof RelativeDateBoundSchema>;

/** Only the bounds the document could not store as a string reach this prop. */
export const DateBoundsSchema = z
  .object({ min: RelativeDateBoundSchema.optional(), max: RelativeDateBoundSchema.optional() })
  .strict();

export type DateBounds = z.infer<typeof DateBoundsSchema>;

/** The `dateBounds` prop of a compiled control node, or `undefined`. */
export function dateBoundsOf(props: unknown): DateBounds | undefined {
  return qcmsPropOf(props, DATE_BOUNDS_PROP, DateBoundsSchema);
}

/** Wraps a vendored control schema so it also accepts the `dateBounds` prop. */
export function withDateBounds(vendored: z.ZodType): z.ZodType<unknown> {
  return withQcmsProps(vendored, { [DATE_BOUNDS_PROP]: DateBoundsSchema });
}

/**
 * The day a relative bound stands for, from the SERVER's day. `@internationalized/date`
 * constrains month arithmetic exactly as the kernel does, so the two agree without
 * sharing code; an unparseable day resolves to no bound rather than throwing in render.
 */
export function resolveRelativeDateBound(
  bound: RelativeDateBound,
  today: string,
): string | undefined {
  let base;
  try {
    base = parseDate(today);
  } catch {
    return undefined;
  }
  const { offset } = bound;
  if (offset === undefined) {
    return base.toString();
  }
  return base.add({ [offset.unit]: offset.amount }).toString();
}
