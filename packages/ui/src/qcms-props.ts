import { z } from "zod";

/**
 * Wrappers for the QCMS-owned props a compiled control carries beside the vendored
 * ones. Every vendored props object is `.strict()` and ADR-22 forbids editing it, so
 * a prop the mapping needs travels in a wrapper that validates it and hands the
 * vendored schema the node without it.
 */

/** The QCMS-owned props a wrapper admits, each by the name it travels under. */
export type QcmsPropSchemas = Readonly<Record<string, z.ZodType>>;

function propsOf(node: unknown): Record<string, unknown> | undefined {
  if (typeof node !== "object" || node === null) return undefined;
  const props = (node as { props?: unknown }).props;
  if (typeof props !== "object" || props === null) return undefined;
  return props as Record<string, unknown>;
}

function withoutQcmsProps(node: unknown, names: readonly string[]): unknown {
  const props = propsOf(node);
  if (props === undefined || !names.some((name) => name in props)) return node;
  const rest: Record<string, unknown> = { ...props };
  for (const name of names) delete rest[name];
  return { ...(node as Record<string, unknown>), props: rest };
}

/**
 * Reads one QCMS-owned prop off a compiled node's props, or `undefined` when it is
 * absent or malformed.
 */
export function qcmsPropOf<T extends z.ZodType>(
  props: unknown,
  name: string,
  schema: T,
): z.infer<T> | undefined {
  const value = propsOf({ props })?.[name];
  if (value === undefined) return undefined;
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/**
 * Wraps a frozen vendored control schema so it also accepts the named QCMS props.
 * An unknown prop is still refused, by the vendored schema that never saw the wrapper.
 */
export function withQcmsProps(vendored: z.ZodType, schemas: QcmsPropSchemas): z.ZodType<unknown> {
  const entries = Object.entries(schemas);
  const names = entries.map(([name]) => name);
  return z.unknown().superRefine((node, ctx) => {
    // Re-issued as `custom` because zod's per-code issue types are not re-addable
    // verbatim across schemas.
    const reissue = (error: z.ZodError, prefix: readonly PropertyKey[]): void => {
      for (const issue of error.issues) {
        ctx.addIssue({ code: "custom", message: issue.message, path: [...prefix, ...issue.path] });
      }
    };
    const props = propsOf(node);
    for (const [name, schema] of entries) {
      const value = props?.[name];
      if (value === undefined) continue;
      const parsed = schema.safeParse(value);
      if (!parsed.success) reissue(parsed.error, ["props", name]);
    }
    const upstream = vendored.safeParse(withoutQcmsProps(node, names));
    if (!upstream.success) reissue(upstream.error, []);
  });
}
