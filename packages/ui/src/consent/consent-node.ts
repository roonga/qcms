/**
 * React-free and dependency-free on purpose: the error-summary module and a server-only
 * decoder read the node type, and a Server Component must not pull a client component
 * into its graph through a transitive import.
 */

/** The compiler's consent node: a named, described group holding one checkbox (ADR-36). */
export const CONSENT_NODE_TYPE = "Consent";

/** The wire value a ticked consent box posts, matching the compiler's boolean encoding. */
export const CONSENT_TRUE_VALUE = "true";
