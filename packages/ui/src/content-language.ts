/** The language a form's own text is written in, as the attributes that mark it (WCAG 3.1.2). */
export interface ContentLanguage {
  readonly lang: string;
  /** Absent where the runtime cannot say which way the script runs. */
  readonly dir?: "ltr" | "rtl";
}

interface TextInfo {
  readonly direction?: string;
}

/** Older engines expose a `textInfo` getter, newer ones a `getTextInfo()` method. */
function directionOf(locale: Intl.Locale): "ltr" | "rtl" | undefined {
  // The TypeScript lib declares neither member yet.
  const holder = locale as Intl.Locale & {
    readonly getTextInfo?: () => TextInfo;
    readonly textInfo?: TextInfo;
  };
  const info = typeof holder.getTextInfo === "function" ? holder.getTextInfo() : holder.textInfo;
  const direction = info?.direction;
  return direction === "rtl" || direction === "ltr" ? direction : undefined;
}

/** `undefined` for a missing or malformed tag, which then leaves the page's own language in force. */
export function contentLanguage(tag: string | null | undefined): ContentLanguage | undefined {
  if (typeof tag !== "string" || tag.trim() === "") return undefined;
  let locale: Intl.Locale;
  try {
    locale = new Intl.Locale(tag.trim());
  } catch {
    return undefined;
  }
  const dir = directionOf(locale);
  return dir === undefined ? { lang: locale.toString() } : { lang: locale.toString(), dir };
}
