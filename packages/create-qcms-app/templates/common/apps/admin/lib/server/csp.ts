/** Next inlines its RSC bootstrap; its nonce must come from the request CSP as well as the response CSP. Inline styles are allowed until `buildStyleReportOnlyCsp` replaces that (the compiled CSS is a linked same-origin file), never inline scripts; data images support enrollment QR codes. */
export function buildAdminCsp(nonce: string): string {
  const directives = [
    `default-src 'self'`,
    `base-uri 'self'`,

    `form-action 'self'`,
    `frame-ancestors 'none'`,
    `object-src 'none'`,
    `img-src 'self' data:`,
    `style-src 'self' 'unsafe-inline'`,
    `script-src 'self' 'nonce-${nonce}'${devScriptSrc()}`,
    `connect-src 'self'`,
    `frame-src 'none'`,
    // A worker falls back through `child-src` to `script-src`, so naming it also keeps the nonce and
    // development's `'unsafe-eval'` off one; the manifest falls back to `default-src`, already this.
    `worker-src 'self'`,
    `manifest-src 'self'`,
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

/** next dev needs eval for sourcemaps and Fast Refresh; production builds inline NODE_ENV and exclude it. */
function devScriptSrc(): string {
  return process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
}
