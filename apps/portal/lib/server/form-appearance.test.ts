import { describe, expect, it } from "vitest";

import {
  formAppearanceCss,
  formLogoSrc,
  headerNames,
  isCompletionPath,
  PACKED_MAX_BYTES,
  packPortalForm,
  parseFormAppearance,
  sessionIdFromPath,
  unpackPortalForm,
  type FormAppearance,
} from "./form-appearance.js";

const LOGO = "a".repeat(64);

function palette(primary: string): Record<string, string> {
  return { primary, "primary-foreground": "#FFFFFF", background: "#fafafa", text: "#111111" };
}

function raw(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    palettes: {
      light: palette("#1D4ED8"),
      dark: palette("#93c5fd"),
      lightHighContrast: palette("#0a2a8a"),
      darkHighContrast: palette("#c7dcff"),
    },
    logo: LOGO,
    face: "atkinson",
    corners: "rounded",
    density: "compact",
    textSize: 18,
    progress: "side-rail",
    pageTint: false,
    ...overrides,
  };
}

function palettes(): Record<string, unknown> {
  return raw()["palettes"] as Record<string, unknown>;
}

function parsed(overrides: Record<string, unknown> = {}): FormAppearance {
  const appearance = parseFormAppearance(raw(overrides));
  if (appearance === null) throw new Error("fixture appearance did not parse");
  return appearance;
}

describe("parseFormAppearance", () => {
  it("reads the axes the portal applies, lower-casing colours", () => {
    const appearance = parsed();
    expect(appearance.palettes.light["primary"]).toBe("#1d4ed8");
    expect(appearance).toMatchObject({
      logo: LOGO,
      face: "atkinson",
      corners: "rounded",
      density: "compact",
      textSize: 18,
    });
  });

  it("is null for a version with no appearance", () => {
    expect(parseFormAppearance(null)).toBeNull();
    expect(parseFormAppearance(undefined)).toBeNull();
  });

  it.each([
    ["a colour that is not hex", { palettes: { ...palettes(), light: { primary: "red" } } }],
    [
      "a value that would close the declaration",
      { palettes: { ...palettes(), dark: { primary: "#000000;}body{x:y" } } },
    ],
    [
      "a token name that is not a bare token",
      { palettes: { ...palettes(), light: { "primary;x": "#000000" } } },
    ],
    ["a missing palette", { palettes: { light: palette("#000000") } }],
    ["a face outside the registry", { face: "papyrus" }],
    ["unknown corners", { corners: "wobbly" }],
    ["unknown density", { density: "cosy" }],
    ["a text size below the base floor", { textSize: 15 }],
    ["a text size above the admin maximum", { textSize: 25 }],
    ["a fractional text size", { textSize: 18.5 }],
    ["a missing text size", { textSize: undefined }],
    ["a logo key that is not a digest", { logo: "../../etc/passwd" }],
  ])("falls back to the deployment for %s", (_name, overrides) => {
    expect(parseFormAppearance(raw(overrides as Record<string, unknown>))).toBeNull();
  });
});

describe("formAppearanceCss", () => {
  it("writes one block per palette, keyed to the root's mode classes", () => {
    const css = formAppearanceCss(parsed());
    const blocks = css.split("\n");
    expect(blocks).toHaveLength(5);
    expect(blocks[0]).toBe(
      "html:root[data-qcms-form-appearance]:not(.dark):not(.hc){--color-primary:#1d4ed8;--color-primary-foreground:#ffffff;--color-background:#fafafa;--color-text:#111111;}",
    );
    expect(blocks[1]).toContain("html:root[data-qcms-form-appearance].dark:not(.hc){");
    expect(blocks[1]).toContain("--color-primary:#93c5fd;");
    expect(blocks[2]).toContain("html:root[data-qcms-form-appearance].hc:not(.dark){");
    expect(blocks[2]).toContain("--color-primary:#0a2a8a;");
    expect(blocks[3]).toContain("html:root[data-qcms-form-appearance].dark.hc{");
    expect(blocks[3]).toContain("--color-primary:#c7dcff;");
    expect(blocks[4]).toBe("html:root[data-qcms-form-appearance]{--text-base:1.125;}");
  });

  it("writes the base text size as a ratio of the browser default", () => {
    for (const [textSize, ratio] of [
      [16, "1"],
      [17, "1.0625"],
      [20, "1.25"],
      [24, "1.5"],
    ] as const) {
      expect(formAppearanceCss(parsed({ textSize }))).toContain(`{--text-base:${ratio};}`);
    }
  });

  it("carries nothing a style element could be broken out of", () => {
    expect(formAppearanceCss(parsed())).toMatch(/^[a-z0-9#:;{}()[\]\-.\n]+$/u);
  });
});

describe("formLogoSrc", () => {
  it("serves the form's logo through the portal's own route, under the environment prefix", () => {
    expect(formLogoSrc(parsed(), "")).toBe(`/logo/${LOGO}`);
    expect(formLogoSrc(parsed(), "/test")).toBe(`/test/logo/${LOGO}`);
  });

  it("is undefined when the form carries no logo", () => {
    expect(formLogoSrc(parsed({ logo: null }), "")).toBeUndefined();
  });
});

describe("sessionIdFromPath", () => {
  it("names the session of a step page", () => {
    expect(sessionIdFromPath("/s/ses_1")).toBe("ses_1");
    expect(sessionIdFromPath("/s/ses_1/")).toBe("ses_1");
  });

  it.each([null, "/", "/f/road-cover", "/s/ses_1/step", "/done", "/s/"])(
    "names none for %s",
    (path) => {
      expect(sessionIdFromPath(path)).toBeUndefined();
    },
  );
});

describe("isCompletionPath", () => {
  it("is the completion page only", () => {
    expect(isCompletionPath("/done")).toBe(true);
    expect(isCompletionPath("/done/")).toBe(true);
    expect(isCompletionPath("/s/ses_1")).toBe(false);
    expect(isCompletionPath(null)).toBe(false);
  });
});

describe("packPortalForm", () => {
  it("round-trips the axes the portal applies, the two names with them", () => {
    const appearance = parsed();
    const form = { appearance, name: "Vehicle insurance quote" };
    expect(unpackPortalForm(packPortalForm(form))).toEqual(form);
    const plain = { appearance: parsed({ logo: null }), name: undefined };
    expect(unpackPortalForm(packPortalForm(plain))).toEqual(plain);
    const branded = {
      appearance: parsed({ brandName: "Northfield Clinic" }),
      name: "Vehicle insurance quote",
    };
    expect(unpackPortalForm(packPortalForm(branded))).toEqual(branded);
  });

  it("carries the form's language, with or without an appearance", () => {
    const language = { lang: "fr-CA", dir: "ltr" } as const;
    const looked = { appearance: parsed(), name: "Devis", language };
    expect(unpackPortalForm(packPortalForm(looked))).toEqual(looked);
    const bare = { appearance: null, name: "Devis", language };
    expect(unpackPortalForm(packPortalForm(bare))).toEqual(bare);
  });

  it("carries a name the separator and the encoding would otherwise eat", () => {
    for (const name of ["A ~ B", "Zoe & Co. 50%", "100% cover~", "Ab~~cd"]) {
      const packed = packPortalForm({ appearance: parsed({ brandName: name }), name });
      expect(packed, name).toMatch(/^[A-Za-z0-9._~%-]+$/u);
      expect(unpackPortalForm(packed), name).toEqual({
        appearance: parsed({ brandName: name }),
        name,
      });
    }
  });

  it("carries a name with no appearance to carry it with", () => {
    const packed = packPortalForm({ appearance: null, name: "Vehicle insurance quote" });
    expect(unpackPortalForm(packed)).toEqual({
      appearance: null,
      name: "Vehicle insurance quote",
    });
  });

  it("has nothing to carry without a name or a packable appearance", () => {
    expect(packPortalForm({ appearance: null, name: undefined })).toBeUndefined();
    const uneven = { ...palettes(), dark: { primary: "#000000" } };
    expect(
      packPortalForm({ appearance: parsed({ palettes: uneven }), name: undefined }),
    ).toBeUndefined();
  });

  it("fits a cookie at the full token set, in characters a cookie carries unencoded", () => {
    const names = Array.from(
      { length: 34 },
      (_, at) => `surface-container-highest-${"x".repeat((at % 7) + 1)}`,
    );
    const full = Object.fromEntries(names.map((name) => [name, "#123abc"]));
    const packed = packPortalForm({
      appearance: parsed({
        palettes: { light: full, dark: full, lightHighContrast: full, darkHighContrast: full },
        brandName: "N".repeat(60),
      }),
      name: "V".repeat(200),
    });
    expect(packed).toMatch(/^[A-Za-z0-9._~-]+$/u);
    expect(packed?.length).toBeLessThan(3000);
  });

  it("drops a non-ASCII title too long for a cookie and keeps the look", () => {
    const name = "自動車保険のお見積り🚗".repeat(60);
    expect(encodeURIComponent(name).length).toBeGreaterThan(4096);
    const appearance = parsed({ brandName: "北野クリニック" });
    const packed = packPortalForm({ appearance, name });
    expect(packed?.length).toBeLessThanOrEqual(PACKED_MAX_BYTES);
    expect(new TextEncoder().encode(packed).length).toBe(packed?.length);
    expect(unpackPortalForm(packed)).toEqual({ appearance, name: undefined });
  });

  it("has nothing to carry when a title too long for a cookie is all there is", () => {
    const name = "é".repeat(1000);
    expect(packPortalForm({ appearance: null, name })).toBeUndefined();
    expect(packPortalForm({ appearance: null, name: "é".repeat(100) })).toBeDefined();
  });

  it.each([
    undefined,
    "",
    "5~~~~atkinson~rounded~compact~18~primary~000000~000000~000000~000000",
    "3~Named~~~atkinson~rounded~compact~18~primary~000000~000000~000000~000000",
    "2~~atkinson~rounded~compact~18~primary~000000~000000~000000~000000",
  ])("unpacks %s to no form at all", (packed) => {
    expect(unpackPortalForm(packed)).toEqual({ appearance: null, name: undefined });
  });

  it.each([
    "4~Named~~~~atkinson~rounded~compact~30~primary~000000~000000~000000~000000",
    "4~Named~~~~atkinson~rounded~compact~1e1~primary~000000~000000~000000~000000",
    "4~Named~~~~atkinson~rounded~compact~~primary~000000~000000~000000~000000",
    "4~Named~~~~atkinson~rounded~compact~18~primary~000000~000000~000000",
    "4~Named~~~~atkinson~rounded~compact~18~primary~00000~000000~000000~000000",
    "4~Named~~~~atkinson~rounded~compact~18~primary~zzzzzz~000000~000000~000000",
    "4~Named~~~~atkinson~rounded~compact~18~Primary;x~000000~000000~000000~000000",
    "4~Named~~../x~~atkinson~rounded~compact~18~primary~000000~000000~000000~000000",
    "4~Named~~~~no-such-face~rounded~compact~18~primary~000000~000000~000000~000000",
    `4~Named~~~${"n".repeat(61)}~atkinson~rounded~compact~18~primary~000000~000000~000000~000000`,
  ])("keeps the name from %s and unpacks no appearance", (packed) => {
    expect(unpackPortalForm(packed)).toEqual({ appearance: null, name: "Named" });
  });

  it("drops a name no decoder can read and keeps the look it came with", () => {
    expect(
      unpackPortalForm(
        "4~%E0%A4%A~~~%E0%A4%A~atkinson~rounded~compact~18~primary~000000~000000~000000~000000",
      ),
    ).toMatchObject({ appearance: { face: "atkinson" }, name: undefined });
  });
});

describe("headerNames", () => {
  const deployment = { name: "Acme Insurance", configured: true };
  const unnamed = { name: "Questionnaire", configured: false };

  it("names the deployment and no form off a form page", () => {
    expect(headerNames({ appearance: null, name: undefined }, deployment)).toEqual({
      brandName: "Acme Insurance",
      formName: undefined,
    });
    expect(headerNames({ appearance: null, name: undefined }, unnamed)).toEqual({
      brandName: "Questionnaire",
      formName: undefined,
    });
  });

  it("prefers the form's own brand name to the deployment's", () => {
    expect(
      headerNames(
        { appearance: parsed({ brandName: "Northfield Clinic" }), name: "Quote" },
        deployment,
      ),
    ).toEqual({ brandName: "Northfield Clinic", formName: "Quote" });
  });

  it("stands the deployment's name in for a form whose appearance sets none", () => {
    expect(headerNames({ appearance: parsed(), name: "Quote" }, deployment)).toEqual({
      brandName: "Acme Insurance",
      formName: "Quote",
    });
  });

  it("falls back to a deployment name only where there is one to fall back to", () => {
    for (const appearance of [null, parsed()]) {
      expect(headerNames({ appearance, name: "Quote" }, deployment)).toEqual({
        brandName: "Acme Insurance",
        formName: "Quote",
      });
      // The catalogue's generic word is not a brand, so it never sits beside a form name.
      expect(headerNames({ appearance, name: "Quote" }, unnamed)).toEqual({
        brandName: undefined,
        formName: "Quote",
      });
    }
  });
});
