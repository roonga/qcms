import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import type { ReactNode } from "react";

import { AppearanceProvider, type AppearanceState } from "@/components/appearance-context";
import { LocaleProvider } from "@/components/locale-context";
import { currentBasePath } from "@/lib/server/environment";
import { FONT_COOKIE, MODE_COOKIE, TEXT_SIZE_COOKIE } from "@/lib/appearance";
import { CATALOG, t } from "@/lib/i18n";
import { RAIL_COOKIE, parseRailSetting } from "@/lib/rail";
import { brandText, documentTitle } from "@/lib/page-title";
import { appLocale, secureCookies } from "@/lib/server/config";
import {
  FORM_APPEARANCE_ATTRIBUTE,
  formAppearanceCss,
  formLogoSrc,
  headerNames,
} from "@/lib/server/form-appearance";
import { modeBootstrapScript } from "@/lib/server/mode-bootstrap";
import { sessionPortalForm } from "@/lib/server/session-appearance";
import {
  modeClass,
  pageFontChoices,
  portalBrand,
  portalMode,
  portalTheme,
  resolveAppearance,
  resolveCorners,
  rootClassName,
} from "@/lib/server/theme";

import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

/*
 * Generated per request rather than a static `metadata` object: the trailing segment is
 * what the header names, which is the form's own name and brand name on a form's page and
 * the deployment's name everywhere else. A page that sets a title gets it after that.
 */
export async function generateMetadata(): Promise<Metadata> {
  const deployment = portalBrand();
  const names = headerNames(await sessionPortalForm(), deployment);
  const brand = brandText(names.brandName, names.formName, deployment.name);
  return {
    title: { default: brand, template: documentTitle("%s", brand) },
    description: t("app.description"),
  };
}

export default async function RootLayout({ children }: { readonly children: ReactNode }) {
  const [headerList, cookieJar, form, basePath] = await Promise.all([
    headers(),
    cookies(),
    sessionPortalForm(),
    currentBasePath(),
  ]);
  const nonce = headerList.get("x-nonce") ?? undefined;

  // Resolved from the request's cookies (ADR-30) so the first paint is already correct
  // rather than corrected after hydration.
  const look = form.appearance;
  const appearance = resolveAppearance(
    {
      mode: cookieJar.get(MODE_COOKIE)?.value,
      font: cookieJar.get(FONT_COOKIE)?.value,
      textSize: cookieJar.get(TEXT_SIZE_COOKIE)?.value,
    },
    look,
  );
  const configuredMode = portalMode();
  const theme = portalTheme();
  const corners = resolveCorners(look);
  const brand = portalBrand();
  const names = headerNames(form, brand);

  const state: AppearanceState = {
    mode: modeClass(appearance.mode),
    font: appearance.font,
    textScale: appearance.textScale,
    fonts: pageFontChoices(look).map((entry) => ({
      key: entry.key,
      label: entry.label,
      group: entry.group,
    })),
    brandName: names.brandName,
    formName: names.formName,
    ...(form.language === undefined ? {} : { formLanguage: form.language }),
    titleBrand: brandText(names.brandName, names.formName, brand.name),
    // A form with an appearance shows its own logo or none, never the deployment's.
    brandLogoSrc: look === null ? brand.logoSrc : formLogoSrc(look, basePath),
    secureCookies: secureCookies(),
    basePath,
  };

  return (
    <html
      lang={CATALOG.language}
      data-theme={theme}
      // The token contract's scope carrier (ADR-38), presence-only: the stylesheets
      // match the bare attribute, and nothing reads the value.
      data-qcms-theme-scope=""
      {...(look === null ? {} : { [FORM_APPEARANCE_ATTRIBUTE]: "" })}
      data-rail={parseRailSetting(cookieJar.get(RAIL_COOKIE)?.value)}
      className={rootClassName(appearance, corners)}
      suppressHydrationWarning
    >
      <head>
        {/* The `nonce` prop is required: Next does not nonce app-authored scripts, so dropping it gets this script
   CSP-blocked. */}
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: modeBootstrapScript(configuredMode, appearance.modeChosen ? state.mode : null),
          }}
        />
        {/* React Aria nonces its run-time `<style>` from this tag's `nonce` property. */}
        <meta property="csp-nonce" nonce={nonce} />
        {look === null ? null : <style nonce={nonce}>{formAppearanceCss(look)}</style>}
        {/* Revealed by CSS rather than conditional rendering so the served HTML is one
            document either way: no hydration boundary and no layout shift. */}
        <noscript>
          <style nonce={nonce}>{".qcms-appearance__apply{display:inline-flex}"}</style>
        </noscript>
      </head>
      <body>
        <a href="#portal-main" className="skip-link">
          {t("action.skipToContent")}
        </a>
        {/* Read on the server and handed down so the server render and the hydrated
            render format dates identically. */}
        <LocaleProvider locale={appLocale()}>
          <AppearanceProvider value={state}>{children}</AppearanceProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
