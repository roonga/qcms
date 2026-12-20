import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { withoutLegacyFormTitle } from "@/lib/legacy-form-title";

interface Compiled {
  readonly documents: readonly { readonly stepId: string; readonly root: unknown }[];
  readonly compilerVersion: string;
}

const GOLDEN = fileURLToPath(new URL("../../../packages/a2ui-compiler/golden/", import.meta.url));

function goldens(
  generation: string,
): readonly { readonly name: string; readonly form: Compiled }[] {
  return readdirSync(`${GOLDEN}${generation}`)
    .filter((file) => file.endsWith(".a2ui.json"))
    .sort()
    .map((name) => ({
      name,
      form: JSON.parse(readFileSync(`${GOLDEN}${generation}/${name}`, "utf8")) as Compiled,
    }));
}

function headings(node: unknown, level: string): number {
  if (Array.isArray(node))
    return node.reduce<number>((sum, child) => sum + headings(child, level), 0);
  if (typeof node !== "object" || node === null) return 0;
  const { type, props, children } = node as {
    type?: unknown;
    props?: { as?: unknown };
    children?: unknown;
  };
  return (type === "Text" && props?.as === level ? 1 : 0) + headings(children, level);
}

describe("a step compiled before v6 loses its form title at render time", () => {
  for (const generation of ["v1", "v2", "v3", "v4", "v5"]) {
    for (const { name, form } of goldens(generation)) {
      it(`${generation} ${name}: only the first step's leading h1 goes`, () => {
        const [first, ...later] = form.documents;
        expect(headings(first?.root, "h1"), "the stored step opens with the title").toBe(1);
        const shown = withoutLegacyFormTitle(first!, form.compilerVersion);
        expect(headings(shown.root, "h1")).toBe(0);
        expect(JSON.stringify(shown)).not.toBe(JSON.stringify(first));
        for (const document of later) {
          expect(withoutLegacyFormTitle(document, form.compilerVersion)).toBe(document);
        }
      });
    }
  }

  // v6 was proven equal to v5 minus that one heading, so the render-time removal must
  // land on the same documents the compiler now emits.
  for (const { name, form } of goldens("v5")) {
    it(`v5 ${name} draws as its v6 recompile`, () => {
      const v6 = JSON.parse(readFileSync(`${GOLDEN}v6/${name}`, "utf8")) as Compiled;
      const shown = form.documents.map((document) =>
        withoutLegacyFormTitle(document, form.compilerVersion),
      );
      expect(shown).toEqual(v6.documents);
    });
  }

  it("leaves the stored document untouched", () => {
    const { form } = goldens("v5")[0]!;
    const before = JSON.stringify(form);
    withoutLegacyFormTitle(form.documents[0]!, form.compilerVersion);
    expect(JSON.stringify(form)).toBe(before);
  });

  for (const { name, form } of goldens("v6")) {
    it(`v6 ${name} is drawn as stored`, () => {
      for (const document of form.documents) {
        expect(withoutLegacyFormTitle(document, form.compilerVersion)).toBe(document);
      }
    });
  }

  it("draws a document whose generation it cannot read as stored", () => {
    const { form } = goldens("v5")[0]!;
    const first = form.documents[0]!;
    for (const version of ["", "0.4", "next", "0.4.0-beta.1", "1.0.0", "0.5.0", "0.10.0"]) {
      expect(withoutLegacyFormTitle(first, version), version).toBe(first);
    }
  });

  it("leaves an older step alone when its first node is not the title heading", () => {
    const step = {
      stepId: "stp_a",
      root: {
        type: "Form",
        children: [
          { type: "Flex", children: [{ type: "Text", props: { as: "h2" }, children: "A" }] },
        ],
      },
    };
    expect(withoutLegacyFormTitle(step, "0.4.0")).toBe(step);
  });
});
