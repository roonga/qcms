import {
  APPEARANCE_CORNERS,
  APPEARANCE_DENSITIES,
  type Appearance,
  deriveAppearance,
} from "../appearance.js";
import type { StyleDeclaration } from "../style.js";
import { STYLE_SECTIONS, STYLE_TEMPLATE_SECTIONS, type StyleSection } from "../style-hooks.js";

/** The shipped themes' accents, as `packages/ui/src/shipped-themes.ts` pins them. */
export const SHIPPED_ACCENTS = [
  { key: "slate", primary: "#2c6e63", secondary: "#4f5b70" },
  { key: "harbor", primary: "#1f5eb8", secondary: "#4a5a75" },
  { key: "sand", primary: "#a24e2c", secondary: "#6d6152" },
  { key: "plum", primary: "#6d28a8", secondary: "#5f5470" },
] as const;

export function appearanceOf(
  accents: { readonly primary: string; readonly secondary: string },
  overrides: Partial<Appearance> = {},
): Appearance {
  const derived = deriveAppearance({ primary: accents.primary, secondary: accents.secondary });
  return {
    palettes: derived.palettes,
    logo: null,
    face: derived.face,
    corners: "subtle",
    density: "comfortable",
    textSize: 16,
    progress: "side-rail",
    pageTint: false,
    ...overrides,
  };
}

/** Every shipped theme under every density and corners preset, with and without a brand name. */
export function shippedAppearances(): {
  readonly label: string;
  readonly appearance: Appearance;
}[] {
  return SHIPPED_ACCENTS.flatMap((accents) =>
    APPEARANCE_DENSITIES.flatMap((density) =>
      APPEARANCE_CORNERS.flatMap((corners) =>
        [undefined, "Northwind"].map((brandName) => ({
          label: `${accents.key} ${density} ${corners} ${brandName ?? "no brand"}`,
          appearance: appearanceOf(
            accents,
            brandName === undefined ? { density, corners } : { density, corners, brandName },
          ),
        })),
      ),
    ),
  );
}

const DECLARATION = /^\s*(--[a-zA-Z0-9-]+)\s*:\s*([^;]*);\s*$/u;

function sectionOpening(media: string | null, selector: string): StyleSection | undefined {
  return STYLE_SECTIONS.find((section) => {
    const syntax = STYLE_TEMPLATE_SECTIONS[section];
    return syntax.media === media && syntax.selector === selector;
  });
}

/**
 * Reads a template as QCMS's own exporter writes it, one declaration per line, standing in for
 * the API's parser so the kernel can prove its round trip on its own.
 */
export function readTemplate(text: string): StyleDeclaration[] {
  const declarations: StyleDeclaration[] = [];
  let media: string | null = null;
  let section: StyleSection | undefined;
  text.split("\n").forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed.startsWith("@") && trimmed.endsWith(" {")) {
      media = trimmed.slice(0, -2);
      return;
    }
    if (trimmed.endsWith(" {")) {
      section = sectionOpening(media, trimmed.slice(0, -2));
      return;
    }
    if (trimmed === "}") {
      if (section === undefined) media = null;
      section = undefined;
      return;
    }
    const match = DECLARATION.exec(line);
    if (match === null || section === undefined) return;
    declarations.push({
      section,
      property: match[1] ?? "",
      value: match[2] ?? "",
      line: index + 1,
      column: line.indexOf("--") + 1,
    });
  });
  return declarations;
}
