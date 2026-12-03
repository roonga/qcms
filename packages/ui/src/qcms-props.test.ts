import { describe, expect, it } from "vitest";
import { z } from "zod";

import { AuthorMessagesSchema, authorMessagesOf, withAuthorMessages } from "./author-messages.ts";
import { withExclusiveOption } from "./exclusive-option.ts";
import { qcmsPropOf, withQcmsProps } from "./qcms-props.ts";

// A stand-in for a vendored props object: strict, so ADR-22's freeze is what the
// wrapper has to work around rather than edit.
const VendoredSchema = z.strictObject({
  type: z.literal("TextField"),
  props: z.strictObject({ name: z.string(), label: z.string() }).optional(),
});

const node = (props: Record<string, unknown>): unknown => ({ type: "TextField", props });

const ExclusiveSchema = z.strictObject({ optionId: z.string() }).strict();

describe("withQcmsProps", () => {
  const wrapped = withQcmsProps(VendoredSchema, {
    messages: AuthorMessagesSchema,
    exclusive: ExclusiveSchema,
  });

  it("accepts a node carrying only vendored props", () => {
    expect(wrapped.safeParse(node({ name: "q_a", label: "A" })).success).toBe(true);
  });

  it("accepts each named prop beside the vendored ones", () => {
    const result = wrapped.safeParse(
      node({
        name: "q_a",
        label: "A",
        messages: { required: "Please answer" },
        exclusive: { optionId: "opt_none" },
      }),
    );
    expect(result.success).toBe(true);
  });

  it("still refuses an unknown prop, which the vendored schema never stopped refusing", () => {
    const result = wrapped.safeParse(node({ name: "q_a", label: "A", sparkle: true }));
    expect(result.success).toBe(false);
    // The strict object reports an unrecognized key at its own path and names it in
    // the message, so the key is what the assertion looks for.
    expect(result.error?.issues.map((issue) => issue.message).join("\n")).toContain("sparkle");
  });

  it("refuses a named prop whose own shape is wrong, at its own path", () => {
    const result = wrapped.safeParse(node({ name: "q_a", label: "A", exclusive: { optionId: 7 } }));
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toContainEqual([
      "props",
      "exclusive",
      "optionId",
    ]);
  });

  it("refuses an unknown key inside a named prop", () => {
    const result = wrapped.safeParse(
      node({ name: "q_a", label: "A", messages: { nonsense: "x" } }),
    );
    expect(result.success).toBe(false);
  });

  it("reports a vendored failure at the vendored path", () => {
    const result = wrapped.safeParse(node({ label: "A", messages: { required: "x" } }));
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toContainEqual(["props", "name"]);
  });

  it("strips only the props it was given a schema for", () => {
    // `exclusive` is not named here, so the vendored strict object sees it and refuses.
    const narrow = withQcmsProps(VendoredSchema, { messages: AuthorMessagesSchema });
    expect(narrow.safeParse(node({ name: "q_a", label: "A", exclusive: {} })).success).toBe(false);
  });

  it("admits a node that is not an object to the vendored schema's own judgement", () => {
    expect(wrapped.safeParse(undefined).success).toBe(false);
    expect(wrapped.safeParse("TextField").success).toBe(false);
  });
});

describe("qcmsPropOf", () => {
  it("round-trips a named prop", () => {
    expect(
      qcmsPropOf({ exclusive: { optionId: "opt_none" } }, "exclusive", ExclusiveSchema),
    ).toEqual({ optionId: "opt_none" });
  });

  it("is undefined for an absent prop, a malformed one, and a props-less node", () => {
    expect(qcmsPropOf({}, "exclusive", ExclusiveSchema)).toBeUndefined();
    expect(
      qcmsPropOf({ exclusive: { optionId: 7 } }, "exclusive", ExclusiveSchema),
    ).toBeUndefined();
    expect(qcmsPropOf(undefined, "exclusive", ExclusiveSchema)).toBeUndefined();
  });
});

describe("withAuthorMessages is one caller of the wrapper", () => {
  const wrapped = withAuthorMessages(VendoredSchema);

  it("accepts the messages prop and refuses an unknown one", () => {
    expect(
      wrapped.safeParse(node({ name: "q_a", label: "A", messages: { max: "Too late" } })).success,
    ).toBe(true);
    expect(wrapped.safeParse(node({ name: "q_a", label: "A", sparkle: 1 })).success).toBe(false);
  });

  it("reads the messages prop back off a compiled node's props", () => {
    expect(authorMessagesOf({ messages: { required: "Please answer" } })).toEqual({
      required: "Please answer",
    });
    expect(authorMessagesOf({ messages: { nonsense: "x" } })).toBeUndefined();
  });
});

describe("wrappers compose, which is how the group carries both props", () => {
  const wrapped = withExclusiveOption(withAuthorMessages(VendoredSchema));

  it("accepts both QCMS props at once", () => {
    const result = wrapped.safeParse(
      node({
        name: "q_a",
        label: "A",
        messages: { exclusive: "On its own, please" },
        exclusive: { optionId: "opt_none" },
      }),
    );
    expect(result.success).toBe(true);
  });

  it("still refuses an unknown prop through both layers", () => {
    expect(wrapped.safeParse(node({ name: "q_a", label: "A", sparkle: 1 })).success).toBe(false);
  });

  it("refuses an unknown key inside the exclusive prop", () => {
    expect(
      wrapped.safeParse(node({ name: "q_a", label: "A", exclusive: { optionId: "o", at: 1 } }))
        .success,
    ).toBe(false);
  });
});
