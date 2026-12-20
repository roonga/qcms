import { describe, expect, it } from "vitest";

import { CONTRAST_PAIRS, checkPalettes, contrastRatio, PALETTE_KINDS } from "./appearance.js";
import {
  canonicalStyleData,
  checkStyleContrast,
  checkStyleData,
  checkStyleDeclarations,
  parseStyleData,
  serializeStyleData,
  STYLE_CONTRAST_PAIRS,
  STYLE_LIMITS,
  type StyleData,
  type StyleDeclaration,
  styleColorResolver,
  styleDeclarationsOf,
  styleDefaultValue,
  styleRequiredRatio,
  validateStyleValue,
} from "./style.js";
import { type StyleHookType, type StyleSection, styleHookByName } from "./style-hooks.js";
import { appearanceOf, SHIPPED_ACCENTS, shippedAppearances } from "./test-support/style.js";

const SLATE = appearanceOf(SHIPPED_ACCENTS[0]);

function declare(section: StyleSection, hook: string, value: string, line = 1): StyleDeclaration {
  return { section, property: `--qcms-${hook}`, value, line, column: 3 };
}

function typeOf(name: string): StyleHookType {
  const type = styleHookByName(name)?.type;
  if (type === undefined) throw new Error(`${name} is not a hook`);
  return type;
}

describe("value validators", () => {
  it.each([
    ["#0F766E", "#0f766e"],
    ["  #abcdef ", "#abcdef"],
  ])("accepts the colour %s as %s", (raw, canonical) => {
    expect(validateStyleValue(typeOf("color-primary"), raw)).toEqual({
      ok: true,
      value: canonical,
    });
  });

  it.each(["#fff", "#abcdefaa", "red", "rgb(0 0 0)", "transparent", "currentcolor"])(
    "refuses the colour %s",
    (raw) => {
      expect(validateStyleValue(typeOf("color-primary"), raw)).toEqual({
        ok: false,
        code: "INVALID_VALUE",
        expected: "a 6-digit hex colour",
      });
    },
  );

  it.each([
    ["card-radius", "12px", "12px"],
    ["card-radius", "12.50PX", "12.5px"],
    ["card-radius", "0", "0px"],
    ["page-gutter", ".75rem", "0.75rem"],
    ["space-field-gap", "1.5em", "1.5em"],
    ["header-brand-letter-spacing", "0.2em", "0.2em"],
    ["motion-duration", "0", "0ms"],
    ["motion-duration", "300ms", "300ms"],
    ["label-weight", "700", "700"],
    ["step-title-line-height", "1.25", "1.25"],
    ["card-shadow", "Medium", "medium"],
  ])("accepts %s: %s as %s", (hook, raw, canonical) => {
    expect(validateStyleValue(typeOf(hook), raw)).toEqual({ ok: true, value: canonical });
  });

  it.each([
    ["card-radius", "12rem", "a number in px"],
    ["card-radius", "12", "a number in px"],
    ["card-radius", "-1px", "a number in px"],
    ["column-width", "50%", "a number in rem"],
    ["motion-duration", "0.2s", "a number in ms"],
    ["label-weight", "550.5", "a whole number"],
    ["label-weight", "bold", "a whole number"],
    ["step-title-line-height", "1.2em", "a number"],
    ["card-edge-style", "double", "one of solid, dashed, dotted"],
    ["page-align", "left", "one of center, start"],
  ])("refuses %s: %s, expecting %s", (hook, raw, expected) => {
    expect(validateStyleValue(typeOf(hook), raw)).toEqual({
      ok: false,
      code: "INVALID_VALUE",
      expected,
    });
  });

  it.each([
    ["card-radius", "33px", "0px", "32px"],
    ["label-size", "0.9rem", "1rem", "1.5rem"],
    ["control-height", "23px", "24px", "72px"],
    ["focus-ring-width", "1px", "2px", "4px"],
    ["step-title-letter-spacing", "0.1em", "0.12em", "0.3em"],
    ["motion-duration", "301ms", "0ms", "300ms"],
    ["column-width", "80rem", "28rem", "72rem"],
    ["label-weight", "900", "400", "800"],
    ["step-title-line-height", "1.1", "1.2", "1.6"],
  ])("refuses %s: %s outside %s to %s", (hook, raw, min, max) => {
    expect(validateStyleValue(typeOf(hook), raw)).toEqual({
      ok: false,
      code: "OUT_OF_RANGE",
      min,
      max,
    });
  });

  it.each([
    "var(--x)",
    "calc(1px + 1px)",
    "attr(data-x)",
    "env(safe-area-inset-top)",
    "if(media(print): 1px)",
    'url("https://example.invalid/a.png")',
    "url(data:image/png;base64,AA)",
    "expression(alert(1))",
    "1px !important",
    "1px; color: red",
    "1px}",
    "\\31 px",
    "1px\u0000",
    "",
    "1px/* x */",
    "/**/1px",
    '"#ffffff"',
    "'1px'",
    "1\npx",
    "#fff\nfff",
    "1px\n}",
    "</style>",
    "1px</style><script>",
    "@import url(x)",
    "@import",
    "\u0661px",
    "\uff11px",
    "#\uff46fffff",
    "\u0663\u0660\u0660",
  ])("refuses the hostile value %j for every type", (raw) => {
    for (const hook of [
      "color-primary",
      "card-radius",
      "label-weight",
      "step-title-line-height",
      "card-shadow",
      "motion-duration",
    ]) {
      expect(validateStyleValue(typeOf(hook), raw).ok, hook).toBe(false);
    }
  });
});

describe("checkStyleDeclarations", () => {
  it("accepts valid declarations into canonical data, in registry order", () => {
    const result = checkStyleDeclarations(
      [
        declare("min40rem", "card-padding", "2.5rem"),
        declare("base", "card-radius", "12PX"),
        declare("base", "column-width", "48rem"),
        declare("light", "color-primary", "#0F766E"),
      ],
      SLATE,
    );
    expect(result.findings).toEqual([]);
    expect(result.data).toEqual({
      templateVersion: 1,
      sections: {
        base: { "column-width": "48rem", "card-radius": "12px" },
        light: { "color-primary": "#0f766e" },
        min40rem: { "card-padding": "2.5rem" },
      },
    });
    expect(Object.keys(result.data?.sections.base ?? {})).toEqual(["column-width", "card-radius"]);
  });

  it("accepts an empty file as empty data", () => {
    expect(checkStyleDeclarations([], SLATE)).toEqual({
      data: { templateVersion: 1, sections: {} },
      findings: [],
    });
  });

  it("refuses the whole file on any error, reporting every finding with its line", () => {
    const result = checkStyleDeclarations(
      [
        declare("base", "card-radius", "12px", 2),
        { section: "base", property: "color", value: "red", line: 3 },
        declare("base", "nope", "1px", 4),
        { section: "base", property: "--QCMS-card-radius", value: "1px", line: 5 },
        declare("base", "color-primary", "#000000", 6),
        declare("forcedColors", "color-primary", "#000000", 7),
        declare("light", "card-radius", "4px", 8),
        declare("base", "rail-width", "20rem", 9),
        declare("forcedColors", "card-radius", "4px", 10),
        declare("base", "card-radius", "13px", 11),
        declare("base", "card-padding", "5rem", 12),
        declare("base", "card-edge-style", "groove", 13),
      ],
      SLATE,
    );
    expect(result.data).toBeNull();
    expect(result.findings.map((finding) => [finding.code, finding.line])).toEqual([
      ["UNKNOWN_HOOK", 3],
      ["UNKNOWN_HOOK", 4],
      ["UNKNOWN_HOOK", 5],
      ["SECTION_NOT_ALLOWED", 6],
      ["SECTION_NOT_ALLOWED", 7],
      ["SECTION_NOT_ALLOWED", 8],
      ["SECTION_NOT_ALLOWED", 9],
      ["SECTION_NOT_ALLOWED", 10],
      ["DUPLICATE_HOOK", 11],
      ["OUT_OF_RANGE", 12],
      ["INVALID_VALUE", 13],
    ]);
    expect(result.findings.every((finding) => finding.severity === "error")).toBe(true);
  });

  it("reports an out-of-range value with its hook, section, line and bounds, and never the value", () => {
    const [finding] = checkStyleDeclarations(
      [declare("min64rem", "control-height", "20px", 7)],
      SLATE,
    ).findings;
    expect(finding).toEqual({
      severity: "error",
      code: "OUT_OF_RANGE",
      message: "--qcms-control-height must be 24px to 72px.",
      hook: "control-height",
      section: "min64rem",
      line: 7,
      column: 3,
      min: "24px",
      max: "72px",
    });
    expect(JSON.stringify(finding)).not.toContain("20px");
  });

  it("reports a wrong unit with what the hook takes", () => {
    const [finding] = checkStyleDeclarations(
      [declare("base", "card-radius", "1rem")],
      SLATE,
    ).findings;
    expect(finding).toMatchObject({
      code: "INVALID_VALUE",
      hook: "card-radius",
      expected: "a number in px",
    });
  });

  it("refuses more declarations than the limit", () => {
    const many = Array.from({ length: STYLE_LIMITS.declarations + 1 }, (_, index) =>
      declare("base", "card-radius", "4px", index + 1),
    );
    const result = checkStyleDeclarations(many, SLATE);
    expect(result.data).toBeNull();
    expect(result.findings[0]).toMatchObject({ code: "TOO_MANY_DECLARATIONS" });
  });

  it("accepts an older or equal template version and refuses a newer one", () => {
    const one = [declare("base", "card-radius", "4px")];
    expect(checkStyleDeclarations(one, SLATE, { templateVersion: 1 }).findings).toEqual([]);
    for (const version of [2, 0, 1.5]) {
      const result = checkStyleDeclarations(one, SLATE, { templateVersion: version });
      expect(result.data).toBeNull();
      expect(result.findings).toEqual([
        expect.objectContaining({ code: "TEMPLATE_VERSION_UNSUPPORTED", severity: "error" }),
      ]);
    }
  });

  it("states the decision 32 limits", () => {
    expect(STYLE_LIMITS).toEqual({ fileBytes: 65_536, declarations: 400, storedBytes: 32_768 });
  });
});

describe("the style contrast check", () => {
  it("keeps the kernel's own 23 pairs, and the shipped themes still pass them", () => {
    expect(CONTRAST_PAIRS).toHaveLength(23);
    for (const accents of SHIPPED_ACCENTS) {
      expect(checkPalettes(appearanceOf(accents).palettes), accents.key).toEqual([]);
    }
  });

  it("keeps its own pairs beside the kernel's, each naming two colour hooks once", () => {
    const keys = STYLE_CONTRAST_PAIRS.map((pair) => `${pair.foreground} ${pair.background}`);
    expect(new Set(keys).size).toBe(keys.length);
    const kernel = new Set(
      CONTRAST_PAIRS.map((pair) => `color-${pair.foreground} color-${pair.background}`),
    );
    for (const pair of STYLE_CONTRAST_PAIRS) {
      expect(kernel.has(`${pair.foreground} ${pair.background}`)).toBe(false);
      for (const name of [pair.foreground, pair.background]) {
        expect(styleHookByName(name)?.type.kind, name).toBe("color");
      }
    }
  });

  it("passes every shipped theme on every style pair in every mode", () => {
    for (const { label, appearance } of shippedAppearances()) {
      for (const mode of PALETTE_KINDS) {
        const resolve = styleColorResolver(
          appearance.palettes[mode],
          {},
          appearance.brandName !== undefined,
        );
        for (const pair of STYLE_CONTRAST_PAIRS) {
          const ratio = contrastRatio(resolve(pair.foreground), resolve(pair.background));
          expect(
            ratio,
            `${label} ${mode} ${pair.foreground} on ${pair.background}`,
          ).toBeGreaterThanOrEqual(styleRequiredRatio(mode, pair.kind));
        }
      }
    }
  });

  it("holds the palette's text to every background it sits on without a hook", () => {
    const keys = new Set(
      STYLE_CONTRAST_PAIRS.map((pair) => `${pair.foreground} ${pair.background}`),
    );
    for (const background of [
      "card-background",
      "group-card-background",
      "header-background",
      "receipt-background",
      "group-table-head-background",
    ]) {
      expect(keys, background).toContain(`color-text ${background}`);
      expect(keys, background).toContain(`color-text-muted ${background}`);
    }
    for (const background of ["card-background", "group-card-background"]) {
      expect(keys).toContain(`color-danger ${background}`);
    }
    for (const background of ["card-background", "group-card-background", "header-background"]) {
      expect(keys).toContain(`color-focus-ring ${background}`);
    }
    expect(keys).toContain("color-text color-ghost-hover");
    for (const edge of [
      "focus-ring-color",
      "button-secondary-edge-color",
      "choice-selected-mark",
      "error-summary-edge-color",
    ]) {
      expect(keys).toContain(`${edge} card-background`);
      expect(keys).toContain(`${edge} group-card-background`);
    }
  });

  it("refuses a dark card in a light section even when every part hook on it is adjusted", () => {
    const light = "#f5f5f5";
    const result = checkStyleDeclarations(
      [
        declare("light", "card-background", "#1a1a1a"),
        ...[
          "step-title-color",
          "label-color",
          "hint-color",
          "required-mark-color",
          "field-error-color",
          "focus-ring-color",
          "button-secondary-edge-color",
          "choice-selected-mark",
          "error-summary-edge-color",
          "button-secondary-text",
        ].map((name) => declare("light", name, light)),
      ],
      SLATE,
    );
    expect(result.data).toBeNull();
    const failing = result.findings
      .filter((finding) => finding.code === "CONTRAST_TOO_LOW")
      .map((finding) => `${finding.hook} on ${finding.against}`);
    expect(failing).toContain("color-text on card-background");
    expect(failing).toContain("color-text-muted on card-background");
    expect(failing).toContain("color-text on group-card-background");
  });

  it("refuses mid-grey cards under a field's error colour even when every hooked colour is set", () => {
    const result = checkStyleDeclarations(
      [
        declare("light", "card-background", "#808080"),
        declare("light", "group-card-background", "#808080"),
        ...[
          "step-title-color",
          "label-color",
          "hint-color",
          "required-mark-color",
          "field-error-color",
          "focus-ring-color",
          "button-secondary-edge-color",
          "choice-selected-mark",
          "error-summary-edge-color",
          "button-secondary-text",
        ].map((name) => declare("light", name, "#000000")),
      ],
      SLATE,
    );
    expect(result.data).toBeNull();
    const failing = result.findings
      .filter((finding) => finding.code === "CONTRAST_TOO_LOW")
      .map((finding) => `${finding.hook} on ${finding.against}`);
    expect(failing).toContain("color-danger on card-background");
    expect(failing).toContain("color-danger on group-card-background");
  });

  it("refuses a table head row the required mark cannot be read on", () => {
    const findings = checkStyleDeclarations(
      [declare("lightHighContrast", "group-table-head-background", "#40c870")],
      SLATE,
    ).findings.filter((finding) => finding.code === "CONTRAST_TOO_LOW");
    expect(findings.map((finding) => `${finding.hook} on ${finding.against}`)).toContain(
      "color-danger on group-table-head-background",
    );
  });

  it("refuses a field background the vendored select, date and number fields' text cannot be read on", () => {
    const failing = checkStyleDeclarations(
      [
        declare("light", "control-background", "#1a1a1a"),
        ...["control-text", "control-placeholder", "focus-ring-color", "choice-selected-mark"].map(
          (name) => declare("light", name, "#f5f5f5"),
        ),
      ],
      SLATE,
    ).findings.map((finding) => `${finding.hook} on ${finding.against}`);
    expect(failing).toContain("color-text on control-background");
    expect(failing).toContain("color-text-muted on control-background");
  });

  it.each([
    ["card-background", "#c0271f", "color-danger-fg on card-background"],
    ["color-ghost-hover", "#5b616b", "color-text-muted on color-ghost-hover"],
    ["color-danger", "#f0f0f0", "color-danger on control-background"],
    ["focus-ring-color", "#eeeeee", "focus-ring-color on color-surface"],
    ["error-summary-background", "#777777", "button-secondary-text on error-summary-background"],
    [
      "error-summary-background",
      "#777777",
      "button-secondary-edge-color on error-summary-background",
    ],
    ["color-danger-subtle", "#777777", "button-secondary-text on color-danger-subtle"],
    ["color-danger-subtle", "#777777", "button-secondary-edge-color on color-danger-subtle"],
    ["group-table-head-background", "#777777", "label-color on group-table-head-background"],
    ["group-table-head-background", "#777777", "hint-color on group-table-head-background"],
    [
      "group-table-head-background",
      "#777777",
      "required-mark-color on group-table-head-background",
    ],
    ["header-background", "#777777", "rail-marker-upcoming-color on header-background"],
    ["progress-text-color", "#eeeeee", "progress-text-color on color-surface"],
  ])("measures a part drawn without its own hook: %s at %s fails %s", (hook, value, pair) => {
    const failing = checkStyleDeclarations([declare("light", hook, value)], SLATE)
      .findings.filter((finding) => finding.code === "CONTRAST_TOO_LOW")
      .map((finding) => `${finding.hook} on ${finding.against}`);
    expect(failing).toContain(pair);
  });

  it("refuses a dark header under the palette's text", () => {
    const failing = checkStyleDeclarations(
      [
        declare("light", "header-background", "#1a1a1a"),
        ...["header-brand-color", "header-form-name-color", "progress-text-color"].map((name) =>
          declare("light", name, "#f5f5f5"),
        ),
      ],
      SLATE,
    ).findings.map((finding) => `${finding.hook} on ${finding.against}`);
    expect(failing).toContain("color-text on header-background");
    expect(failing).toContain("color-text-muted on header-background");
  });

  it("measures stored data that only passed the schema without throwing", () => {
    const data: StyleData = {
      templateVersion: 1,
      sections: {
        light: { "card-radius": "4px", "label-color": "red", nowhere: "#000000" },
        base: { "label-color": "#000000" },
      },
    };
    expect(() => checkStyleContrast(data, SLATE)).not.toThrow();
    expect(checkStyleContrast(data, SLATE)).toEqual([]);
  });

  it("compares a palette stored in capitals as the lowercase value it is", () => {
    const upper = appearanceOf(SHIPPED_ACCENTS[1]);
    const palettes = Object.fromEntries(
      PALETTE_KINDS.map((mode) => [
        mode,
        Object.fromEntries(
          Object.entries(upper.palettes[mode]).map(([token, value]) => [
            token,
            value.toUpperCase(),
          ]),
        ),
      ]),
    ) as unknown as typeof upper.palettes;
    const shouting = { ...upper, palettes };
    const echoed: StyleData = {
      templateVersion: 1,
      sections: Object.fromEntries(
        PALETTE_KINDS.map((mode) => [
          mode,
          Object.fromEntries(
            STYLE_CONTRAST_PAIRS.flatMap((pair) => [pair.foreground, pair.background]).map(
              (name) => [name, styleColorResolver(palettes[mode], {}, false)(name)],
            ),
          ),
        ]),
      ),
    };
    expect(JSON.stringify(echoed)).not.toMatch(/#[0-9a-f]*[A-F]/u);
    expect(checkStyleContrast(echoed, shouting)).toEqual([]);
  });

  it("measures nothing for a file that moves no colour, in any shipped theme", () => {
    for (const { label, appearance } of shippedAppearances()) {
      const resolved: StyleData = {
        templateVersion: 1,
        sections: Object.fromEntries(
          PALETTE_KINDS.map((mode) => [
            mode,
            Object.fromEntries(
              STYLE_CONTRAST_PAIRS.flatMap((pair) => [pair.foreground, pair.background]).map(
                (name) => [
                  name,
                  styleColorResolver(
                    appearance.palettes[mode],
                    {},
                    appearance.brandName !== undefined,
                  )(name),
                ],
              ),
            ),
          ]),
        ),
      };
      expect(checkStyleContrast(resolved, appearance), label).toEqual([]);
    }
  });

  it("reports a failing pair with both hooks, the mode, the ratio and the minimum", () => {
    const result = checkStyleDeclarations([declare("light", "label-color", "#999999", 4)], SLATE);
    expect(result.data).toBeNull();
    expect(result.findings).toEqual([
      {
        severity: "error",
        code: "CONTRAST_TOO_LOW",
        message: "--qcms-label-color on --qcms-card-background in light is 2.84:1, below 4.5:1.",
        hook: "label-color",
        against: "card-background",
        mode: "light",
        section: "light",
        ratio: 2.84,
        required: 4.5,
      },
      expect.objectContaining({
        code: "CONTRAST_TOO_LOW",
        hook: "label-color",
        against: "group-card-background",
      }),
      expect.objectContaining({
        code: "CONTRAST_TOO_LOW",
        hook: "label-color",
        against: "group-table-head-background",
      }),
    ]);
  });

  it("holds text to 7:1 in the high-contrast sections and 4.5:1 elsewhere", () => {
    expect(styleRequiredRatio("light", "text")).toBe(4.5);
    expect(styleRequiredRatio("darkHighContrast", "text")).toBe(7);
    expect(styleRequiredRatio("lightHighContrast", "non-text")).toBe(3);
    const grey = "#666666";
    expect(checkStyleDeclarations([declare("light", "hint-color", grey)], SLATE).findings).toEqual(
      [],
    );
    const strict = checkStyleDeclarations(
      [declare("lightHighContrast", "hint-color", grey)],
      SLATE,
    );
    expect(strict.findings[0]).toMatchObject({
      code: "CONTRAST_TOO_LOW",
      mode: "lightHighContrast",
      required: 7,
    });
  });

  it("selects pairs by mode: a colour set in one mode is measured there and nowhere else", () => {
    const findings = checkStyleDeclarations(
      [declare("dark", "label-color", "#222222")],
      SLATE,
    ).findings;
    expect(findings.length).toBeGreaterThan(0);
    expect(new Set(findings.map((finding) => finding.mode))).toEqual(new Set(["dark"]));
  });

  it("follows a palette hook into the part hooks that default to it", () => {
    const findings = checkStyleDeclarations(
      [declare("light", "color-surface", "#333333")],
      SLATE,
    ).findings;
    const against = new Set(findings.map((finding) => `${finding.hook} on ${finding.against}`));
    expect(against).toContain("color-text on color-surface");
    expect(against).toContain("label-color on card-background");
    expect(against).toContain("header-brand-color on header-background");
  });

  it("measures an edge at 3:1 and the secondary button over the card it shows through", () => {
    const edge = checkStyleDeclarations(
      [declare("light", "button-secondary-edge-color", "#dddddd")],
      SLATE,
    ).findings;
    expect(edge.find((finding) => finding.against === "card-background")).toMatchObject({
      required: 3,
    });
    const label = checkStyleDeclarations(
      [declare("light", "button-secondary-text", "#bbbbbb")],
      SLATE,
    ).findings;
    expect(label.map((finding) => finding.against)).toContain("button-secondary-background");
  });

  it("warns on a pair within 0.3 of its minimum, and keeps the data", () => {
    const result = checkStyleDeclarations([declare("light", "hint-color", "#767676")], SLATE);
    expect(result.data).not.toBeNull();
    expect(result.findings[0]).toMatchObject({
      severity: "warning",
      code: "CONTRAST_NEAR_THRESHOLD",
      ratio: 4.54,
      required: 4.5,
    });
  });

  it("measures the form name against the header with the default the brand name decides", () => {
    const branded = appearanceOf(SHIPPED_ACCENTS[0], { brandName: "Northwind" });
    const light = branded.palettes.light;
    expect(styleColorResolver(light, {}, true)("header-form-name-color")).toBe(light["text-muted"]);
    expect(styleColorResolver(light, {}, false)("header-form-name-color")).toBe(light.text);
    expect(() => styleColorResolver(light, {}, true)("card-radius")).toThrow(TypeError);
  });
});

describe("stored style data", () => {
  it("parses canonical data and refuses an unknown section or a malformed name", () => {
    const data = { templateVersion: 1, sections: { base: { "card-radius": "4px" } } };
    expect(parseStyleData(data)).toEqual({ ok: true, value: data });
    expect(parseStyleData({ ...data, sections: { print: {} } }).ok).toBe(false);
    expect(parseStyleData({ ...data, sections: { base: { "Card Radius": "4px" } } }).ok).toBe(
      false,
    );
    expect(parseStyleData({ templateVersion: 0, sections: {} }).ok).toBe(false);
    for (const value of ["4px;}</style><script>", "#FFFFFF", "1px 2px", "", "x".repeat(65)]) {
      expect(parseStyleData({ ...data, sections: { base: { "card-radius": value } } }).ok).toBe(
        false,
      );
    }
  });

  it("serializes in registry order whatever order it was built in", () => {
    const shuffled: StyleData = {
      templateVersion: 1,
      sections: {
        light: { "color-text": "#111111", "color-background": "#ffffff" },
        base: { zzz: "1px", "card-radius": "4px", "column-width": "40rem", Zed: "1px", zz: "1px" },
        dark: {},
      },
    };
    expect(serializeStyleData(shuffled)).toBe(
      '{"templateVersion":1,"sections":{"base":{"column-width":"40rem","card-radius":"4px","Zed":"1px","zz":"1px","zzz":"1px"},"light":{"color-background":"#ffffff","color-text":"#111111"}}}',
    );
    expect(canonicalStyleData(canonicalStyleData(shuffled))).toEqual(canonicalStyleData(shuffled));
  });

  it("re-checks stored data by the same path as a file", () => {
    const data: StyleData = {
      templateVersion: 1,
      sections: {
        base: { "card-radius": "40px", gone: "1px" },
        light: { "label-color": "#999999" },
      },
    };
    expect(styleDeclarationsOf(data)).toHaveLength(3);
    expect(checkStyleData(data, SLATE).map((finding) => finding.code)).toEqual([
      "OUT_OF_RANGE",
      "UNKNOWN_HOOK",
      "CONTRAST_TOO_LOW",
      "CONTRAST_TOO_LOW",
      "CONTRAST_TOO_LOW",
    ]);
  });

  it("resolves no default for a colour hook outside a palette", () => {
    const entry = styleHookByName("card-background");
    if (entry === undefined) throw new Error("missing");
    expect(() => styleDefaultValue(entry, SLATE, "base")).toThrow(TypeError);
  });
});
