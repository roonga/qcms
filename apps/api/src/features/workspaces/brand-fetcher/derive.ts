import { getDomain } from "tldts";

import { deriveAppearance } from "@roonga/qcms-core";
import type { AppearanceSeed } from "@roonga/qcms-core";

import { DeriveResult } from "../schema.js";
import {
  SCAN_LIMITS,
  cssColor,
  customProperty,
  headingFontFamily,
  rankCandidates,
  rootDeclarations,
  rulesOf,
} from "./css-colors.js";
import { BrandFetchRefused, LogoRefused } from "./port.js";
import type { BeforeContact, BrandFetcher, LogoCodec, ReencodedLogo } from "./port.js";
import { FETCH_LIMITS } from "./policy.js";

export { SCAN_LIMITS, cssColor } from "./css-colors.js";

/** The page held no colour to derive from; the fetch itself succeeded. */
export class NothingToDerive extends Error {
  constructor() {
    super("nothing to derive");
    this.name = "NothingToDerive";
  }
}

export interface PageSignals {
  readonly themeColor: string | undefined;
  readonly css: string;
  readonly stylesheets: readonly URL[];
  readonly logo: URL | undefined;
}

const isSpace = (char: string | undefined): boolean =>
  char !== undefined && " \t\n\r\f".includes(char);

function skipSpace(text: string, at: number): number {
  let index = at;
  while (isSpace(text[index])) index += 1;
  return index;
}

function readValue(text: string, at: number): { readonly value: string; readonly next: number } {
  const quote = text[at];
  if (quote === '"' || quote === "'") {
    const end = text.indexOf(quote, at + 1);
    const stop = end === -1 ? text.length : end;
    return { value: text.slice(at + 1, stop), next: stop + 1 };
  }
  let index = at;
  while (index < text.length && !isSpace(text[index])) index += 1;
  return { value: text.slice(at, index), next: index };
}

/** `raw` is what follows the tag name, up to but not including the closing `>`. */
function attributesOf(raw: string): Map<string, string> {
  const attributes = new Map<string, string>();
  const text = raw.endsWith("/") ? raw.slice(0, -1) : raw;
  let index = skipSpace(text, 0);
  while (index < text.length) {
    const start = index;
    while (index < text.length && !isSpace(text[index]) && text[index] !== "=") index += 1;
    const name = text.slice(start, index).toLowerCase();
    index = skipSpace(text, index);
    let value = "";
    if (text[index] === "=") {
      const read = readValue(text, skipSpace(text, index + 1));
      value = read.value;
      index = read.next;
    }
    if (name !== "" && !attributes.has(name)) attributes.set(name, value);
    index = skipSpace(text, Math.max(index, start + 1));
  }
  return attributes;
}

/** ASCII letters only, so every index into the result is an index into the original. */
function asciiLower(text: string): string {
  return text.replaceAll(/[A-Z]+/gu, (run) => run.toLowerCase());
}

const READ_TAGS = ["link", "meta", "style"] as const;
type ReadTag = (typeof READ_TAGS)[number];

/** The tag name at `at`, if it is one the scan reads and ends at a space, `/` or `>`. */
function readTagAt(lower: string, at: number): ReadTag | undefined {
  for (const name of READ_TAGS) {
    if (!lower.startsWith(name, at)) continue;
    const next = lower[at + name.length];
    if (next === undefined || next === "/" || next === ">" || isSpace(next)) return name;
  }
  return undefined;
}

interface Markup {
  readonly links: Map<string, string>[];
  readonly metas: Map<string, string>[];
  readonly styles: string[];
}

interface Scan {
  readonly html: string;
  readonly lower: string;
  readonly markup: Markup;
  /** The next `>` at or after the last tag read, or -1 once there is none. */
  close: number;
  tagsRead: number;
}

function readStyle(scan: Scan, after: number, readable: boolean): number {
  const end = scan.lower.indexOf("</style", after);
  if (end === -1) return -1;
  if (readable) scan.markup.styles.push(scan.html.slice(after, end));
  return scan.lower.indexOf("<", end + 1);
}

/** Reads the comment or tag at `at`, and answers where the next `<` is, or -1 to stop. */
function scanStep(scan: Scan, at: number): number {
  const { lower } = scan;
  if (lower.startsWith("<!--", at)) {
    const end = lower.indexOf("-->", at + 4);
    return end === -1 ? -1 : lower.indexOf("<", end + 3);
  }
  const name = readTagAt(lower, at + 1);
  if (name === undefined) return lower.indexOf("<", at + 1);
  if (scan.close < at) scan.close = lower.indexOf(">", at);
  if (scan.close === -1) return -1;
  scan.tagsRead += 1;
  const after = scan.close + 1;
  const readable = after - at <= SCAN_LIMITS.maxTagLength;
  if (name === "style") return readStyle(scan, after, readable);
  if (readable) {
    const attributes = attributesOf(scan.html.slice(at + 1 + name.length, scan.close));
    (name === "link" ? scan.markup.links : scan.markup.metas).push(attributes);
  }
  return lower.indexOf("<", after);
}

/**
 * Every search starts past where the last one of its kind ended, and the next `>` is found
 * once and reused, so each character is read a fixed number of times.
 */
function scanMarkup(html: string): Markup {
  const scan: Scan = {
    html,
    lower: asciiLower(html),
    markup: { links: [], metas: [], styles: [] },
    close: -1,
    tagsRead: 0,
  };
  let at = scan.lower.indexOf("<");
  while (at !== -1 && scan.tagsRead < SCAN_LIMITS.maxTags) at = scanStep(scan, at);
  return scan.markup;
}

function relTokens(attributes: Map<string, string>): string[] {
  return (attributes.get("rel") ?? "").toLowerCase().split(/\s+/u);
}

function sameSiteUrl(href: string | undefined, base: URL, site: string | null): URL | undefined {
  if (href === undefined || href.trim() === "") return undefined;
  let url: URL;
  try {
    url = new URL(href, base);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:") return undefined;
  if (getDomain(url.hostname, { allowPrivateDomains: true }) !== site) return undefined;
  return url;
}

const RASTER_PATH = /\.(?:png|jpe?g)$/iu;
const RASTER_TYPE = /^image\/(?:png|jpeg)$/iu;

function rasterCandidate(attributes: Map<string, string>, href: string | undefined): boolean {
  const type = attributes.get("type");
  if (type !== undefined) return RASTER_TYPE.test(type.trim());
  return href !== undefined && RASTER_PATH.test(href.split(/[?#]/u)[0] ?? "");
}

/**
 * Reads only what a theme needs. Subresources are taken from the page's own registrable
 * domain alone, and a logo only where the markup says it is PNG or JPEG, so the derive
 * never fetches what it would then have to refuse.
 */
export function scanPage(html: string, pageUrl: URL): PageSignals {
  const site = getDomain(pageUrl.hostname, { allowPrivateDomains: true });
  const { links, metas, styles } = scanMarkup(html);

  const themeColor = metas
    .find((m) => m.get("name")?.toLowerCase() === "theme-color")
    ?.get("content");
  const css = styles.join("\n");
  const stylesheets = links
    .filter((l) => relTokens(l).includes("stylesheet"))
    .map((l) => sameSiteUrl(l.get("href"), pageUrl, site))
    .filter((url): url is URL => url !== undefined)
    .slice(0, FETCH_LIMITS.maxStylesheets);

  const icon = (rel: string): URL | undefined => {
    const found = links.find(
      (l) => relTokens(l).includes(rel) && rasterCandidate(l, l.get("href")),
    );
    return sameSiteUrl(found?.get("href"), pageUrl, site);
  };
  const ogImage = metas.find((m) => m.get("property")?.toLowerCase() === "og:image");
  const logo =
    icon("apple-touch-icon") ??
    icon("icon") ??
    (ogImage !== undefined && rasterCandidate(ogImage, ogImage.get("content"))
      ? sameSiteUrl(ogImage.get("content"), pageUrl, site)
      : undefined);

  return { themeColor, css, stylesheets, logo };
}

/** What one page and its stylesheets offered, before the kernel turns it into palettes. */
export interface BrandSeed {
  readonly seed: AppearanceSeed;
  /** Accent colours the site might mean as its own, best first. `seed.primary` is the first. */
  readonly candidates: readonly string[];
}

/**
 * The accents a site offers, ranked by what each colour is doing rather than by how often it
 * appears, with the page's own `theme-color` and the fetched logo's dominant colour weighed
 * beside the stylesheet. The face is the heading face where the site sets one.
 */
export function brandSeedFrom(
  themeColor: string | undefined,
  css: string,
  logoColor?: string,
): BrandSeed {
  const rules = rulesOf(css);
  const root = rootDeclarations(rules);
  const candidates = rankCandidates({ themeColor, rules, logoColor });
  const primary = candidates[0];
  if (primary === undefined) throw new NothingToDerive();
  const secondary = customProperty(rules, ["secondary"]);
  const text = cssColor(root.get("color"));
  const background = cssColor(root.get("background-color") ?? root.get("background"));
  const fontFamily = headingFontFamily(rules);
  return {
    candidates,
    seed: {
      primary,
      ...(secondary === undefined || secondary === primary ? {} : { secondary }),
      ...(text === undefined ? {} : { text }),
      ...(background === undefined ? {} : { background }),
      ...(fontFamily === undefined ? {} : { fontFamily }),
    },
  };
}

export function seedFrom(
  themeColor: string | undefined,
  css: string,
  logoColor?: string,
): AppearanceSeed {
  return brandSeedFrom(themeColor, css, logoColor).seed;
}

export interface DeriveDeps {
  readonly fetcher: BrandFetcher;
  readonly codec: LogoCodec;
  /** Stores the re-encoded logo and answers its key, or null where it may not be stored. */
  readonly storeLogo: (logo: ReencodedLogo) => Promise<string | null>;
  /** Passed to every fetch, so each host contacted is recorded before it is (W4). */
  readonly beforeContact?: BeforeContact;
  /** Told why a refused logo was left out of a derive that otherwise succeeds. */
  readonly onLogoDropped?: (reason: string) => void;
  /**
   * The face the site named, which is a string the page wrote and so never leaves in the
   * strict {@link DeriveResult} (M1). The route answers it beside the result, for the person.
   */
  readonly onSiteFont?: (family: string | null) => void;
}

const UTF8 = new TextDecoder("utf-8", { fatal: false });

/** Decoded and re-encoded but not yet stored, so a derive that finds no colour stores nothing. */
async function readLogo(deps: DeriveDeps, url: URL): Promise<ReencodedLogo | null> {
  try {
    const fetched = await deps.fetcher.fetch(url, "logo", deps.beforeContact);
    return await deps.codec.reencode(fetched.body);
  } catch (err: unknown) {
    if (!(err instanceof BrandFetchRefused) && !(err instanceof LogoRefused)) throw err;
    deps.onLogoDropped?.(err.reason);
    return null;
  }
}

/**
 * The page, up to two of its stylesheets and one logo, each through the fetcher on its own
 * (F8). A refused page or stylesheet refuses the derive; a refused logo leaves it without
 * one. What leaves is the strict {@link DeriveResult}: colours, registry faces and a logo
 * key, and nothing the page wrote (M1).
 */
export async function deriveTheme(deps: DeriveDeps, url: string): Promise<DeriveResult> {
  const page = await deps.fetcher.fetch(url, "page", deps.beforeContact);
  const signals = scanPage(UTF8.decode(page.body), page.url);
  const sheets: string[] = [signals.css];
  for (const sheet of signals.stylesheets) {
    const fetched = await deps.fetcher.fetch(sheet, "stylesheet", deps.beforeContact);
    sheets.push(UTF8.decode(fetched.body));
  }
  const logo = signals.logo === undefined ? null : await readLogo(deps, signals.logo);
  const brand = brandSeedFrom(
    signals.themeColor,
    sheets.join("\n"),
    ...(logo?.dominant === undefined || logo.dominant === null ? [] : [logo.dominant]),
  );
  const logoKey = logo === null ? null : await deps.storeLogo(logo);

  const derived = deriveAppearance(brand.seed);
  deps.onSiteFont?.(derived.report.face.requested);
  return DeriveResult.parse({
    palettes: derived.palettes,
    face: derived.face,
    faceCandidates: derived.report.face.candidates,
    faceMatch: derived.report.face.kind,
    candidates: brand.candidates,
    pageTint: derived.pageTint,
    logoKey,
    corrections: derived.report.corrections.map((c) => ({
      palette: c.palette,
      token: c.token,
      from: c.from,
      to: c.to,
    })),
    tintDropped: derived.report.tintDropped,
  });
}
