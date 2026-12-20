import { TURNSTILE_ORIGIN } from "../turnstile";
import type { ChallengeProvider } from "./challenge";

/**
 * The Content-Security-Policy. The challenge origin's allowance is conditional on the provider flag, and the
 * per-request nonce is what lets `script-src` authorize the inline theme bootstrap without
 * `'unsafe-inline'`.
 */
export function buildCsp(provider: ChallengeProvider, nonce: string): string {
  const turnstile = provider === "turnstile" ? ` ${TURNSTILE_ORIGIN}` : "";
  const directives = [
    `default-src 'self'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
    `object-src 'none'`,
    `img-src 'self' data:`,
    // The compiled CSS is a linked same-origin file. `'unsafe-inline'` covers the inline `<style>` elements
    // and `style` attributes until `buildStyleReportOnlyCsp` replaces it (issue 1575).
    `style-src 'self' 'unsafe-inline'`,
    `script-src 'self' 'nonce-${nonce}'${turnstile}${devScriptSrc()}`,
    `connect-src 'self'${turnstile}`,
    `frame-src${turnstile === "" ? " 'none'" : turnstile}`,
  ];
  return directives.join("; ");
}

/**
 * The style policy the enforced one moves to, sent as `Content-Security-Policy-Report-Only` until then
 * (SEC-9): every `<style>` element needs the nonce, and `style` attributes stay allowed. It names the style
 * directives alone because each policy is checked on its own and the enforced one already holds the rest.
 */
export function buildStyleReportOnlyCsp(nonce: string): string {
  return `style-src 'self' 'nonce-${nonce}'; style-src-attr 'unsafe-inline'`;
}

// `next dev` needs eval for sourcemaps and Fast Refresh. `next build` inlines `NODE_ENV` as
// `production`, so built output never carries it. Read per call so a test can state both.
function devScriptSrc(): string {
  return process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
}
