import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { PALETTE_KINDS } from "./appearance.js";
import { checkStyleDeclarations, type StyleData, validateStyleValue } from "./style.js";
import {
  blankStyleTemplate,
  exportStyleTemplate,
  generateStyleCss,
  matchesStyleOutputGrammar,
  readStyleTemplateVersion,
  STYLE_TARGETS,
  styleTemplateHeader,
} from "./style-css.js";
import {
  STYLE_HOOKS,
  STYLE_SECTIONS,
  type StyleHook,
  type StyleSection,
  styleHookByName,
} from "./style-hooks.js";
import { renderStyleHookReference } from "./style-reference.js";
import {
  appearanceOf,
  readTemplate,
  SHIPPED_ACCENTS,
  shippedAppearances,
} from "./test-support/style.js";

const SLATE = appearanceOf(SHIPPED_ACCENTS[0]);

function data(sections: StyleData["sections"]): StyleData {
  return { templateVersion: 1, sections };
}

/** A value inside the hook's own range, so every hook can be shown to generate. */
function sampleValue(entry: StyleHook): string {
  const type = entry.type;
  switch (type.kind) {
    case "color":
      return "#123456";
    case "length":
    case "time":
      return `${String(type.max)}${type.unit}`;
    case "number":
      return String(type.min);
    case "keyword":
      return type.values.at(-1) ?? "";
    default: {
      const unreachable: never = type;
      return unreachable;
    }
  }
}

function arbitraryValue(entry: StyleHook): fc.Arbitrary<string> {
  const type = entry.type;
  switch (type.kind) {
    case "color":
      return fc
        .integer({ min: 0, max: 0xff_ff_ff })
        .map((n) => `#${n.toString(16).padStart(6, "0")}`);
    case "length":
    case "time":
      return fc
        .integer({ min: Math.ceil(type.min * 100), max: Math.floor(type.max * 100) })
        .map((n) => `${String(n / 100)}${type.unit}`);
    case "number":
      return type.integer
        ? fc.integer({ min: type.min, max: type.max }).map(String)
        : fc.integer({ min: type.min * 100, max: type.max * 100 }).map((n) => String(n / 100));
    case "keyword":
      return fc.constantFrom(...type.values);
    default: {
      const unreachable: never = type;
      return unreachable;
    }
  }
}

const HOSTILE_VALUES = [
  "1px/* x */",
  '"#ffffff"',
  "'1px'",
  "1\npx",
  "#fff\nfff",
  "4px;}</style><script>alert(1)</script>",
  "</style>",
  "@import url(x)",
  "#000000;}\n:root{color:red",
  "\u0661px",
  "\uff11px",
  "var(--x)",
  "1px !important",
];

/** Stored data as only the type system shapes it: any section, any name, any string. */
const arbitraryStored: fc.Arbitrary<StyleData> = fc
  .array(
    fc.tuple(
      fc.constantFrom(...STYLE_SECTIONS),
      fc.oneof(fc.constantFrom(...STYLE_HOOKS.map((entry) => entry.name)), fc.string()),
      fc.oneof(
        fc.string({ unit: "binary" }),
        fc.constantFrom(...HOSTILE_VALUES),
        fc.constantFrom("4px", "#123456", "1.5", "small", "0", "#ABCDEF"),
      ),
    ),
    { maxLength: 40 },
  )
  .map((entries) => {
    const sections: Partial<Record<StyleSection, Record<string, string>>> = {};
    for (const [section, name, value] of entries) {
      sections[section] = { ...sections[section], [name]: value };
    }
    return data(sections);
  });

const DECLARATION_LINE = /^ {2,4}--qcms-([a-z0-9-]+): ([^\n]*);$/u;

const arbitraryData: fc.Arbitrary<StyleData> = fc
  .array(
    fc
      .constantFrom(
        ...STYLE_HOOKS.flatMap((entry) => entry.sections.map((section) => ({ entry, section }))),
      )
      .chain(({ entry, section }) =>
        arbitraryValue(entry).map((value) => ({ section, name: entry.name, value })),
      ),
    { maxLength: 60 },
  )
  .map((entries) => {
    const sections: Partial<Record<StyleSection, Record<string, string>>> = {};
    for (const entry of entries) {
      sections[entry.section] = { ...sections[entry.section], [entry.name]: entry.value };
    }
    return data(sections);
  });

describe("generateStyleCss", () => {
  it("writes nothing for empty data", () => {
    for (const target of STYLE_TARGETS) {
      expect(generateStyleCss(data({}), target)).toBe("");
      expect(matchesStyleOutputGrammar("", target)).toBe(true);
    }
  });

  it("writes one line for every registry row, in every section it allows, for both targets", () => {
    for (const target of STYLE_TARGETS) {
      for (const entry of STYLE_HOOKS) {
        for (const section of entry.sections) {
          const css = generateStyleCss(
            data({ [section]: { [entry.name]: sampleValue(entry) } }),
            target,
          );
          const lines = css.split("\n").filter((line) => line.includes("--qcms-"));
          expect(lines, `${target} ${entry.name} ${section}`).toHaveLength(1);
          expect(lines[0]).toContain(`--qcms-${entry.name}: `);
          expect(matchesStyleOutputGrammar(css, target)).toBe(true);
        }
      }
    }
  });

  it("matches the written grammar for any valid data, for both targets", () => {
    fc.assert(
      fc.property(arbitraryData, fc.constantFrom(...STYLE_TARGETS), (style, target) => {
        const css = generateStyleCss(style, target);
        expect(matchesStyleOutputGrammar(css, target)).toBe(true);
        for (const line of css.split("\n")) {
          if (line.includes(":") && line.endsWith(";")) expect(line.trim()).toMatch(/^--qcms-/u);
        }
      }),
    );
  });

  it("writes nothing for a hostile stored value, in any hook, section or target", () => {
    for (const target of STYLE_TARGETS) {
      for (const entry of STYLE_HOOKS) {
        for (const value of HOSTILE_VALUES) {
          const section = entry.sections[0] ?? "base";
          expect(generateStyleCss(data({ [section]: { [entry.name]: value } }), target)).toBe("");
        }
      }
    }
  });

  it("keeps the grammar for arbitrary stored strings, for both targets", () => {
    fc.assert(
      fc.property(arbitraryStored, fc.constantFrom(...STYLE_TARGETS), (style, target) => {
        const css = generateStyleCss(style, target);
        expect(matchesStyleOutputGrammar(css, target)).toBe(true);
        expect(css).not.toMatch(/<|@import|\/\*|!important|"|'/u);
      }),
    );
  });

  it("writes the portal's media queries and the preview's container queries", () => {
    const style = data({
      base: { "card-radius": "4px" },
      light: { "color-primary": "#0f766e" },
      darkHighContrast: { "color-text": "#ffffff" },
      min40rem: { "card-padding": "2rem" },
      min64rem: { "rail-width": "20rem" },
      forcedColors: { "focus-ring-width": "3px" },
    });
    expect(generateStyleCss(style, "portal")).toBe(
      [
        ":root {\n  --qcms-card-radius: 4px;\n}\n",
        ":root:not(.dark):not(.hc) {\n  --qcms-color-primary: #0f766e;\n}\n",
        ":root.dark.hc {\n  --qcms-color-text: #ffffff;\n}\n",
        "@media (min-width: 40rem) {\n  :root {\n    --qcms-card-padding: 2rem;\n  }\n}\n",
        "@media (min-width: 64rem) {\n  :root {\n    --qcms-rail-width: 20rem;\n  }\n}\n",
        "@media (forced-colors: active) {\n  :root {\n    --qcms-focus-ring-width: 3px;\n  }\n}\n",
      ].join("\n"),
    );
    const preview = generateStyleCss(style, "preview");
    expect(preview).toContain("@container qcms-respondent (min-width: 40rem) {");
    expect(preview).toContain("@container qcms-respondent (min-width: 64rem) {");
    expect(preview).toContain(".qcms-builder-device [data-qcms-theme-scope].dark.hc {");
    expect(preview).not.toContain(":root");
    expect(matchesStyleOutputGrammar(preview, "preview")).toBe(true);
    expect(matchesStyleOutputGrammar(preview, "portal")).toBe(false);
  });

  it("writes a keyword's listed output and keeps motion inside the no-preference wrapper", () => {
    const css = generateStyleCss(
      data({
        base: {
          "card-shadow": "small",
          "button-shadow": "none",
          "motion-duration": "200ms",
          "motion-easing": "standard",
        },
      }),
      "portal",
    );
    expect(css).toBe(
      [
        ":root {",
        "  --qcms-card-shadow: 0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1);",
        "  --qcms-button-shadow: none;",
        "}",
        "",
        "@media (prefers-reduced-motion: no-preference) {",
        "  :root {",
        "    --qcms-motion-duration: 200ms;",
        "    --qcms-motion-easing: cubic-bezier(0.4, 0, 0.2, 1);",
        "  }",
        "}",
        "",
      ].join("\n"),
    );
    expect(matchesStyleOutputGrammar(css, "portal")).toBe(true);
  });

  it("drops each entry the registry no longer honours and keeps the rest", () => {
    const css = generateStyleCss(
      data({
        base: {
          "card-radius": "4px",
          gone: "1px",
          "column-width": "90rem",
          "color-text": "#000000",
          "label-weight": "url(x)",
        },
        forcedColors: { "color-text": "#000000", "card-radius": "1px" },
      }),
      "portal",
    );
    expect(css).toBe(":root {\n  --qcms-card-radius: 4px;\n}\n");
  });
});

describe("the output grammar", () => {
  it.each([
    ":root {\n  color: red;\n}\n",
    '@import "a.css";\n',
    ":root {\n  --qcms-card-radius: url(a);\n}\n",
    ":root {\n  --qcms-card-radius: 1px !important;\n}\n",
    ":root {\n  --qcms-card-radius: var(--x);\n}\n",
    ":root {\n  --qcms-nope: 1px;\n}\n",
    "body {\n  --qcms-card-radius: 1px;\n}\n",
    ":root {\n  --qcms-card-radius: 1px;\n",
    "@media print {\n  :root {\n    --qcms-card-radius: 1px;\n  }\n}\n",
    "@media (min-width: 40rem) {\n  --qcms-card-radius: 1px;\n}\n",
    ":root {\n  --qcms-card-radius: 1px;\n}\n}\n",
    ":root {\n\n}\n",
    "--qcms-card-radius: 1px;\n",
    ":root {\n  --qcms-card-radius: #123456;\n}\n",
    ":root {\n  --qcms-color-text: 4px;\n}\n",
    ":root {\n  --qcms-card-radius: 4rem;\n}\n",
    ":root {\n  --qcms-card-radius: 04px;\n}\n",
    ":root {\n  --qcms-card-radius: 400px;\n}\n",
    ":root {\n  --qcms-card-shadow: small;\n}\n",
    ":root {\n  --qcms-label-weight: 450.5;\n}\n",
    ":root {\n  --qcms-motion-easing: ease-in-out;\n}\n",
  ])("refuses %j", (css) => {
    expect(matchesStyleOutputGrammar(css, "portal")).toBe(false);
  });
});

describe("the exporter", () => {
  it("round-trips every shipped theme: read back, the same typed data, the same bytes", () => {
    for (const { label, appearance } of shippedAppearances()) {
      const first = exportStyleTemplate(appearance);
      const read = checkStyleDeclarations(readTemplate(first), appearance);
      expect(read.findings, label).toEqual([]);
      expect(read.data, label).not.toBeNull();
      const style = read.data ?? data({});
      const second = exportStyleTemplate(appearance, style);
      expect(second, label).toBe(first);
      expect(checkStyleDeclarations(readTemplate(second), appearance).data, label).toEqual(style);
      expect(exportStyleTemplate(appearance), label).toBe(first);
    }
  });

  it("writes every hook in every section it allows, under the template's own syntax", () => {
    const template = exportStyleTemplate(SLATE);
    const declarations = readTemplate(template);
    const expected = STYLE_HOOKS.reduce((sum, entry) => sum + entry.sections.length, 0);
    expect(declarations).toHaveLength(expected);
    expect(template.startsWith(`${styleTemplateHeader()}\n`)).toBe(true);
    expect(template).toContain(".qcms-form.dark.high-contrast {");
    expect(template).toContain("@media (forced-colors: active) {\n  .qcms-form {");
    expect(new TextEncoder().encode(template).length).toBeLessThan(65_536);
  });

  it("writes a stored value it cannot honour as the value the form shows instead", () => {
    const style = data({
      base: { "card-radius": "4px;}</style><script>alert(1)</script>" },
      light: { "card-background": "#000000;}\n:root{color:red", "color-text": "#111111" },
    });
    const template = exportStyleTemplate(SLATE, style);
    expect(template).not.toMatch(/<|:root|alert/u);
    expect(template).toBe(exportStyleTemplate(SLATE, data({ light: { "color-text": "#111111" } })));
    const declarations = readTemplate(template);
    expect(
      declarations.find(
        (entry) => entry.section === "base" && entry.property === "--qcms-card-radius",
      )?.value,
    ).toBe("10px");
  });

  it("writes only honoured, canonical values for arbitrary stored strings", () => {
    const plain = exportStyleTemplate(SLATE).split("\n");
    fc.assert(
      fc.property(arbitraryStored, (style) => {
        const lines = exportStyleTemplate(SLATE, style).split("\n");
        expect(lines).toHaveLength(plain.length);
        lines.forEach((line, index) => {
          const before = plain[index] ?? "";
          if (line === before) return;
          const match = DECLARATION_LINE.exec(line);
          expect(match, line).not.toBeNull();
          expect(DECLARATION_LINE.exec(before)?.[1]).toBe(match?.[1]);
          const entry = styleHookByName(match?.[1] ?? "");
          const value = match?.[2] ?? "";
          expect(entry && validateStyleValue(entry.type, value)).toEqual({ ok: true, value });
        });
      }),
    );
  });

  it("round-trips a palette stored in capitals: no finding, and the same bytes again", () => {
    const base = appearanceOf(SHIPPED_ACCENTS[3], { brandName: "Northwind" });
    const palettes = Object.fromEntries(
      PALETTE_KINDS.map((mode) => [
        mode,
        Object.fromEntries(
          Object.entries(base.palettes[mode]).map(([token, value]) => [token, value.toUpperCase()]),
        ),
      ]),
    ) as unknown as typeof base.palettes;
    const shouting = { ...base, palettes };
    const first = exportStyleTemplate(shouting);
    const read = checkStyleDeclarations(readTemplate(first), shouting);
    expect(read.findings).toEqual([]);
    const second = exportStyleTemplate(shouting, read.data ?? data({}));
    expect(second).toBe(first);
  });

  it("writes a style sheet's own values over what the appearance gives", () => {
    const style = data({
      base: { "card-radius": "4px", "card-padding": "1rem" },
      min40rem: { "column-width": "60rem" },
      light: { "color-surface": "#fafafa" },
    });
    const declarations = readTemplate(exportStyleTemplate(SLATE, style));
    const value = (section: StyleSection, hook: string): string | undefined =>
      declarations.find((entry) => entry.section === section && entry.property === `--qcms-${hook}`)
        ?.value;
    expect(value("base", "card-radius")).toBe("4px");
    expect(value("min40rem", "card-padding")).toBe("1rem");
    expect(value("min64rem", "card-padding")).toBe("1rem");
    expect(value("min64rem", "column-width")).toBe("60rem");
    expect(value("base", "column-width")).toBe("42rem");
    expect(value("light", "card-background")).toBe("#fafafa");
    expect(value("dark", "card-background")).toBe(SLATE.palettes.dark.surface);
    expect(value("min40rem", "control-height")).toBe("44px");
  });

  it("resolves Density and Corners into lengths, the wide card padding included", () => {
    const compact = appearanceOf(SHIPPED_ACCENTS[1], { density: "compact", corners: "pill" });
    const declarations = readTemplate(exportStyleTemplate(compact));
    const value = (section: StyleSection, hook: string): string | undefined =>
      declarations.find((entry) => entry.section === section && entry.property === `--qcms-${hook}`)
        ?.value;
    expect(value("base", "card-padding")).toBe("0.875rem");
    expect(value("min40rem", "card-padding")).toBe("1.5rem");
    expect(value("base", "control-height")).toBe("36px");
    expect(value("base", "button-radius")).toBe("999px");
    expect(value("base", "card-radius")).toBe("20px");
    expect(value("base", "choice-checkbox-radius")).toBe("8px");
  });

  it("keeps the Theme controls in a comment that author text cannot close", () => {
    const hostile = appearanceOf(SHIPPED_ACCENTS[2], {
      brandName: "Acme */ .qcms-form { --qcms-card-radius: 0px; } /*\nnext",
      logo: "a".repeat(64),
      progress: "top-indicator",
    });
    const template = exportStyleTemplate(hostile);
    expect(template).toContain('brand name "Acme * / .qcms-form');
    expect(template).toContain("progress top-indicator, logo set");
    expect(template.split("*/")[1]?.startsWith("\n")).toBe(true);
    const read = checkStyleDeclarations(readTemplate(template), hostile);
    expect(read.findings).toEqual([]);
    expect(read.data?.sections.base?.["card-radius"]).toBe("10px");
  });

  it("writes a blank template that lists every hook and sets nothing", () => {
    const blank = blankStyleTemplate(SLATE);
    expect(readTemplate(blank)).toEqual([]);
    expect(blank).toContain("/* --qcms-card-radius: 10px; */");
    expect(blank).toContain("/* --qcms-color-primary: ");
    expect(checkStyleDeclarations(readTemplate(blank), SLATE).data).toEqual(data({}));
  });

  it("reads the template version from the header comment", () => {
    expect(readStyleTemplateVersion(styleTemplateHeader())).toBe(1);
    expect(readStyleTemplateVersion(" /* QCMS style template, version 12 */ ")).toBe(12);
    expect(readStyleTemplateVersion("/* some other comment */")).toBeNull();
  });
});

describe("the hook reference", () => {
  it("is generated from the registry into the docs site", async () => {
    const page = [
      "---",
      "title: Style template hooks",
      "description: Every hook of the style template, generated from the QCMS hook registry.",
      "---",
      "",
      "{/* Generated by packages/core/src/style-css.test.ts from the hook registry. Do not edit. */}",
      "",
      "Every line a style template may hold, by group. A colour is written in the four mode sections",
      "(light, dark and the two high-contrast sections); every other hook in the sections its row",
      "lists. Contrast names the pairs each colour is measured in: text at 4.5:1 (7:1 in high",
      "contrast), edges and marks at 3:1. A pair is measured only in a mode where the style sheet",
      "moves one of its two colours. See [Theming](/qcms/build/theming/) for how a style sheet sits on",
      "top of the Theme controls.",
      "",
      renderStyleHookReference(),
      "",
    ].join("\n");
    await expect(page).toMatchFileSnapshot(
      "../../../apps/site/src/content/docs/reference/style-template.mdx",
    );
  });
});
