/** The page's CSP nonce, from the root layout's `csp-nonce` meta tag. The property, because the browser blanks the attribute. */
export function documentCspNonce(): string {
  const meta = document.querySelector('meta[property="csp-nonce"]');
  return meta instanceof HTMLMetaElement ? meta.nonce : "";
}

const codeMirrorNonced = new WeakSet<Document>();

/**
 * The nonce for CodeMirror's style element, given only on the document's first editor. CodeMirror keeps one
 * `<style>` per document and, given the nonce again, compares it with the blanked attribute and writes it
 * back where a CSS selector could read it (SEC-9).
 */
export function codeMirrorCspNonce(): string {
  if (codeMirrorNonced.has(document)) return "";
  codeMirrorNonced.add(document);
  return documentCspNonce();
}
