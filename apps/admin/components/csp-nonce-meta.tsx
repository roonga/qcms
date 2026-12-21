"use client";

import { useState } from "react";

/**
 * The `csp-nonce` meta tag React Aria and the condition JSON editor read. It keeps the first nonce it is
 * given: a refreshed root layout brings the nonce minted for that request, which this document's policy
 * does not name.
 */
export function CspNonceMeta({ nonce }: { readonly nonce: string | undefined }) {
  const [documentNonce] = useState(nonce);
  return <meta property="csp-nonce" nonce={documentNonce} />;
}
