import type { Appearance } from "@roonga/qcms-core";

import { DEFAULT_TEXT_SIZE } from "./text-size.ts";

/** A palette set as the drawer carries it: plain data, so no core runtime reaches the browser. */
export type ThemePalettes = Appearance["palettes"];

/** One row of the drawer's Theme list: a shipped theme or one of the workspace's own. */
export interface ThemeOption {
  readonly key: string;
  readonly name: string;
  readonly palettes: ThemePalettes;
  readonly face: Appearance["face"];
  readonly corners: Appearance["corners"];
  readonly pageTint: boolean;
  readonly logo: string | null;
}

/** One face the drawer offers, with the label the registry gives it. */
export interface FaceChoice {
  readonly key: string;
  readonly label: string;
}

/** One colour the contrast check moved, as a derive reports it. */
export interface ThemeCorrection {
  readonly palette: string;
  readonly token: string;
  readonly from: string;
  readonly to: string;
}

/**
 * What one derive answered: colours, a registry face and a stored logo key, and the report of
 * what was moved to keep it readable. No page text, because the route sends none; the one
 * thing the site wrote, the name of its own font, travels beside the result as `siteFont`.
 */
export interface DerivedTheme {
  readonly palettes: ThemePalettes;
  readonly face: string;
  /** `face` first, then the registry faces nearest it. */
  readonly faceCandidates: readonly string[];
  readonly faceMatch: string;
  /** Accent colours the site might mean as its own, best first. */
  readonly candidates: readonly string[];
  readonly pageTint: boolean;
  readonly logoKey: string | null;
  readonly corrections: readonly ThemeCorrection[];
  readonly tintDropped: readonly string[];
  /** The face the site named, or null where it named none the registry lacks. */
  readonly siteFont: string | null;
}

/** The colours and face an author settled on, which the palette route turns into palettes. */
export interface ThemeSeed {
  readonly primary: string;
  readonly text?: string;
  readonly background?: string;
  readonly face?: string;
  readonly pageTint?: boolean;
}

/** A theme as the create route takes it: the look, its name and the host a derive read. */
export interface NewWorkspaceTheme {
  readonly name: string;
  readonly palettes: ThemePalettes;
  readonly face: string;
  readonly corners: string;
  readonly pageTint: boolean;
  readonly logoKey: string | null;
  readonly sourceHost: string | null;
}

/** The derived look over the appearance the drawer is showing, which Done then saves. */
export function appearanceFromDerived(derived: DerivedTheme, base: Appearance | null): Appearance {
  return appearanceFromTheme(
    {
      key: "",
      name: "",
      palettes: derived.palettes,
      face: derived.face as Appearance["face"],
      corners: base?.corners ?? DEFAULT_CORNERS,
      pageTint: derived.pageTint,
      logo: derived.logoKey,
    },
    base,
  );
}

export const SHIPPED_THEME_PREFIX = "shipped";
export const WORKSPACE_THEME_PREFIX = "workspace";

export function shippedThemeKey(name: string): string {
  return `${SHIPPED_THEME_PREFIX}:${name}`;
}

export function workspaceThemeKey(themeId: string): string {
  return `${WORKSPACE_THEME_PREFIX}:${themeId}`;
}

export const DEFAULT_CORNERS: Appearance["corners"] = "subtle";
export const DEFAULT_DENSITY: Appearance["density"] = "comfortable";
export const DEFAULT_PROGRESS: Appearance["progress"] = "top-indicator";

/**
 * A theme carries the look: palettes, face, corners, page tint and logo. Density, text size and
 * progress are the form's own, so choosing a theme leaves them where the author put them.
 */
export function appearanceFromTheme(theme: ThemeOption, base: Appearance | null): Appearance {
  return {
    palettes: theme.palettes,
    logo: theme.logo,
    face: theme.face,
    corners: theme.corners,
    pageTint: theme.pageTint,
    density: base?.density ?? DEFAULT_DENSITY,
    textSize: base?.textSize ?? DEFAULT_TEXT_SIZE,
    progress: base?.progress ?? DEFAULT_PROGRESS,
    ...(base?.brandName === undefined ? {} : { brandName: base.brandName }),
  };
}

/* The saved look returns in the API's own key order and hex case, so a textual comparison would
   stop recognising the theme it was chosen from. */
function canonicalPalettes(palettes: ThemePalettes): string {
  return JSON.stringify(
    Object.entries(palettes as Record<string, Record<string, string>>)
      .map(([kind, palette]) => [
        kind,
        Object.entries(palette)
          .map(([token, colour]) => `${token}:${colour.toLowerCase()}`)
          .sort(),
      ])
      .sort(([left], [right]) => String(left).localeCompare(String(right))),
  );
}

function samePalettes(a: ThemePalettes, b: ThemePalettes): boolean {
  return canonicalPalettes(a) === canonicalPalettes(b);
}

/** The theme whose palettes the appearance carries, so the list can mark one row current. */
export function currentThemeKey(
  appearance: Appearance | null,
  themes: readonly ThemeOption[],
): string | undefined {
  if (appearance === null) return undefined;
  return themes.find((theme) => samePalettes(theme.palettes, appearance.palettes))?.key;
}

export function sameAppearance(a: Appearance | null, b: Appearance | null): boolean {
  if (a === null || b === null) return a === b;
  return JSON.stringify(a) === JSON.stringify(b);
}

export function themeSwatch(palettes: ThemePalettes): readonly [string, string, string] {
  const light = palettes.light;
  return [light.primary, light.background, light.text];
}
