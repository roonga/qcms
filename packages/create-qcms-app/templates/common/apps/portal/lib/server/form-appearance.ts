import { fontByKey } from "@roonga/qcms-ui/fonts";
import { z } from "zod";

// Relative, not the `@/` alias: Vitest resolves no Next path aliases.
import { DEFAULT_TEXT_BASE, DENSITY_LEVELS, TEXT_BASE_MAX, TEXT_BASE_MIN } from "../appearance";

import { contentLanguage, type ContentLanguage } from "@roonga/qcms-ui/messages";

import { PORTAL_CORNERS } from "./theme";

const PALETTE_KINDS = ["light", "dark", "lightHighContrast", "darkHighContrast"] as const;
type PaletteKind = (typeof PALETTE_KINDS)[number];

/**
 * Both patterns are what makes the generated stylesheet safe to inline: a token name and
 * a value can carry nothing but these characters into the CSS text.
 */
const TOKEN_NAME = /^[a-z]+(?:-[a-z]+)*$/u;
const HEX = /^#[0-9a-f]{6}$/iu;
const LOGO_KEY = /^[0-9a-f]{64}$/u;

const Palette = z.record(
  z.string().regex(TOKEN_NAME),
  z
    .string()
    .regex(HEX)
    .transform((value) => value.toLowerCase()),
);

/** The axes the portal applies; the API validated the whole appearance already. */
const FormAppearanceSchema = z.object({
  palettes: z.object(
    Object.fromEntries(PALETTE_KINDS.map((kind) => [kind, Palette])) as Record<
      PaletteKind,
      typeof Palette
    >,
  ),
  logo: z.string().regex(LOGO_KEY).nullable(),
  /** The same 1 to 60 characters the kernel accepts; absent where the form sets none. */
  brandName: z.string().min(1).max(60).optional(),
  face: z.string().refine((key) => fontByKey(key) !== undefined),
  corners: z.enum(PORTAL_CORNERS),
  density: z.enum(DENSITY_LEVELS),
  textSize: z.number().int().min(TEXT_BASE_MIN).max(TEXT_BASE_MAX),
});

export type FormAppearance = z.infer<typeof FormAppearanceSchema>;

/** `null` for a version with no appearance and for anything malformed: both fall back to the deployment. */
export function parseFormAppearance(raw: unknown): FormAppearance | null {
  if (raw === null || raw === undefined) return null;
  const parsed = FormAppearanceSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Presence-only, like `data-qcms-theme-scope`: the generated rules match the bare attribute. */
export const FORM_APPEARANCE_ATTRIBUTE = "data-qcms-form-appearance";

/**
 * One class more than the theme's own `[data-theme].dark.hc` block in every mode, so a
 * form's palette outranks every deployment theme without depending on stylesheet order.
 */
const SCOPE = `html:root[${FORM_APPEARANCE_ATTRIBUTE}]`;
const SELECTORS: Readonly<Record<PaletteKind, string>> = {
  light: `${SCOPE}:not(.dark):not(.hc)`,
  dark: `${SCOPE}.dark:not(.hc)`,
  lightHighContrast: `${SCOPE}.hc:not(.dark)`,
  darkHighContrast: `${SCOPE}.dark.hc`,
};

/**
 * The form's four palettes as token blocks keyed to the root's mode classes, and its base
 * text size as a ratio of the browser default, which `theme.css` multiplies by the
 * respondent's scale.
 */
export function formAppearanceCss(appearance: FormAppearance): string {
  const palettes = PALETTE_KINDS.map((kind) => {
    const declarations = Object.entries(appearance.palettes[kind])
      .map(([token, value]) => `--color-${token}:${value};`)
      .join("");
    return `${SELECTORS[kind]}{${declarations}}`;
  });
  const base = appearance.textSize / DEFAULT_TEXT_BASE;
  return [...palettes, `${SCOPE}{--text-base:${String(base)};}`].join("\n");
}

/** The form's logo through the portal's own logo route, so SEC-9's `img-src 'self'` holds. */
export function formLogoSrc(appearance: FormAppearance, basePath: string): string | undefined {
  return appearance.logo === null ? undefined : `${basePath}/logo/${appearance.logo}`;
}

const PACKED_VERSION = "4";
const PACKED_SEPARATOR = "~";
const FACE_KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

/** What the respondent page needs of the form the session is pinned to. */
export interface PortalForm {
  /** The appearance frozen with that version, or null where the form sets none. */
  readonly appearance: FormAppearance | null;
  /** The form's own name as that version froze it, or undefined off a form's page. */
  readonly name: string | undefined;
  /** The language the form's own text is written in, where it is known. */
  readonly language?: ContentLanguage;
}

export const NO_PORTAL_FORM: PortalForm = { appearance: null, name: undefined };

/**
 * Author wording can hold anything, the separator included, so it travels percent-encoded.
 * `encodeURIComponent` leaves `~` alone, which is exactly the character that must not survive.
 */
function encodedText(value: string | undefined): string {
  return encodeURIComponent(value ?? "").replaceAll("~", "%7E");
}

function decodedText(value: string | undefined): string | undefined {
  if (value === undefined || value === "") return undefined;
  try {
    return decodeURIComponent(value);
  } catch {
    return undefined;
  }
}

/**
 * The appearance in a form small enough for a cookie (the four palettes share one name
 * list) and written only in characters a cookie value carries unencoded. `undefined`
 * when the palettes do not share one token set.
 */
function packedAppearance(appearance: FormAppearance): readonly string[] | undefined {
  const names = Object.keys(appearance.palettes.light).sort();
  const rows: string[] = [];
  for (const kind of PALETTE_KINDS) {
    const palette = appearance.palettes[kind];
    if (Object.keys(palette).sort().join(".") !== names.join(".")) return undefined;
    rows.push(names.map((name) => (palette[name] ?? "").slice(1)).join(""));
  }
  if (!FACE_KEY.test(appearance.face)) return undefined;
  return [
    appearance.logo ?? "",
    encodedText(appearance.brandName),
    appearance.face,
    appearance.corners,
    appearance.density,
    String(appearance.textSize),
    names.join("."),
    ...rows,
  ];
}

/**
 * Under the 4096 bytes a browser keeps for a cookie's name and value together. The packed
 * value is ASCII, so its length is its size in bytes.
 */
export const PACKED_MAX_BYTES = 4000;

/**
 * `undefined` where there is nothing to carry: no name and no packable appearance. A form
 * title is unbounded, so one too long to fit is dropped rather than cut, and the page falls
 * back to its own heading; where even the look does not fit there is nothing to carry.
 */
export function packPortalForm(form: PortalForm): string | undefined {
  const appearance = form.appearance === null ? undefined : packedAppearance(form.appearance);
  for (const name of [form.name, undefined]) {
    if (name === undefined && appearance === undefined) return undefined;
    const packed = [
      PACKED_VERSION,
      encodedText(name),
      encodedText(form.language?.lang),
      ...(appearance ?? []),
    ].join(PACKED_SEPARATOR);
    if (packed.length <= PACKED_MAX_BYTES) return packed;
  }
  return undefined;
}

/** The inverse of {@link packPortalForm}, validated as strictly as the API's own copy. */
export function unpackPortalForm(packed: string | undefined): PortalForm {
  if (packed === undefined) return NO_PORTAL_FORM;
  const [version, name, tag, logo, brandName, face, corners, density, textSize, joined, ...rows] =
    packed.split(PACKED_SEPARATOR);
  if (version !== PACKED_VERSION) return NO_PORTAL_FORM;
  const formName = decodedText(name);
  const language = contentLanguage(decodedText(tag));
  const plain: PortalForm = {
    appearance: null,
    name: formName,
    ...(language === undefined ? {} : { language }),
  };
  if (joined === undefined || rows.length !== PALETTE_KINDS.length) return plain;
  const names = joined.split(".");
  const palettes: Record<string, Record<string, string>> = {};
  for (const [at, kind] of PALETTE_KINDS.entries()) {
    const row = rows[at] ?? "";
    if (row.length !== names.length * 6) return plain;
    palettes[kind] = Object.fromEntries(
      names.map((token, index) => [token, `#${row.slice(index * 6, index * 6 + 6)}`]),
    );
  }
  return {
    appearance: parseFormAppearance({
      palettes,
      logo: logo === "" ? null : logo,
      brandName: decodedText(brandName),
      face,
      corners,
      density,
      textSize: /^\d{2}$/u.test(textSize ?? "") ? Number(textSize) : undefined,
    }),
    name: formName,
    ...(language === undefined ? {} : { language }),
  };
}

/** The two names the header shows, in header order. */
export interface HeaderNames {
  readonly brandName: string | undefined;
  readonly formName: string | undefined;
}

/**
 * A form's own brand name wins. Where it sets none, the deployment's name stands in as it
 * does on a page with no form, and only where the deployment set one: the catalogue's
 * generic default never sits beside a form name.
 */
export function headerNames(
  form: PortalForm,
  deployment: { readonly name: string; readonly configured: boolean },
): HeaderNames {
  if (form.name === undefined) return { brandName: deployment.name, formName: undefined };
  const own = form.appearance?.brandName;
  return {
    brandName: own ?? (deployment.configured ? deployment.name : undefined),
    formName: form.name,
  };
}

const SESSION_PATH = /^\/s\/([^/]+)\/?$/u;

/** The session a step page belongs to, from the environment-stripped path. */
export function sessionIdFromPath(path: string | null): string | undefined {
  if (path === null) return undefined;
  return SESSION_PATH.exec(path)?.[1];
}

/** The completion page, which has no session left to read and keeps the look it was handed at submit. */
export function isCompletionPath(path: string | null): boolean {
  return path === "/done" || path === "/done/";
}
