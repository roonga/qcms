import { z } from "zod";

import { qcmsPropOf, withQcmsProps } from "./qcms-props.ts";

/** The name the ADR-32 messages record travels under on a compiled control. */
export const AUTHOR_MESSAGES_PROP = "messages";

/**
 * The ADR-32 `messages` prop. The key set restates the kernel's `ValidationMessageKey`
 * rather than importing it, so the client bundle stays kernel-free; the golden corpus
 * proves the two agree.
 */
export const AuthorMessagesSchema = z
  .object({
    required: z.string().optional(),
    requiredTrue: z.string().optional(),
    minLength: z.string().optional(),
    maxLength: z.string().optional(),
    pattern: z.string().optional(),
    min: z.string().optional(),
    max: z.string().optional(),
    integer: z.string().optional(),
    decimalPlaces: z.string().optional(),
    minSelected: z.string().optional(),
    maxSelected: z.string().optional(),
    exclusive: z.string().optional(),
  })
  .strict();

export type AuthorMessages = z.infer<typeof AuthorMessagesSchema>;

/** The `messages` prop of a compiled control node, or `undefined`. */
export function authorMessagesOf(props: unknown): AuthorMessages | undefined {
  return qcmsPropOf(props, AUTHOR_MESSAGES_PROP, AuthorMessagesSchema);
}

/** Wraps a vendored control schema so it also accepts the `messages` prop. */
export function withAuthorMessages(vendored: z.ZodType): z.ZodType<unknown> {
  return withQcmsProps(vendored, { [AUTHOR_MESSAGES_PROP]: AuthorMessagesSchema });
}
