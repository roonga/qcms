import { IntlMessageFormat } from "intl-messageformat";

import type { MailMessage } from "./mailer.js";

export type SignInLinkPurpose = "account-created" | "reactivated" | "reset";

/** Every emailed sign-in link is single-use and lives this long (`docs/WORKSPACE_ACCESS.md`, section 7). */
export const SIGN_IN_LINK_TTL_HOURS = 72;

/** The product name every message carries, so renaming it is one edit. */
const PRODUCT_NAME = "QCMS";

type EmailKey =
  | `signIn.${SignInLinkPurpose}.${"subject" | "intro" | "action"}`
  | "signIn.actionLine"
  | "signIn.expiry"
  | "signIn.ignore";

/** What a translation of the emails supplies: one ICU template for every key. */
export interface EmailCatalog {
  /** The catalog's own language, which the HTML part declares and the plural forms follow. */
  readonly language: string;
  readonly messages: Readonly<Record<EmailKey, string>>;
}

export const EMAIL_CATALOG: EmailCatalog = {
  language: "en",
  messages: {
    "signIn.account-created.subject": "Your {product} account",
    "signIn.account-created.intro": "An account has been created for you on {product}.",
    "signIn.account-created.action":
      "Sign in to set your password and set up two-step verification",
    "signIn.reactivated.subject": "Your {product} account has been reactivated",
    "signIn.reactivated.intro": "Your {product} account has been reactivated.",
    "signIn.reactivated.action":
      "Sign in to set a new password and set up two-step verification again",
    // A reset takes the password, the two-step verification or both, and the message cannot
    // say which without naming what is still live on the account.
    "signIn.reset.subject": "Sign in to {product} again",
    "signIn.reset.intro": "Your {product} sign-in has been reset.",
    "signIn.reset.action": "Sign in to finish resetting your sign-in",
    "signIn.actionLine": "{action}:",
    "signIn.expiry":
      "This link works once and expires in {hours, plural, one {{hours} hour} other {{hours} hours}}.",
    "signIn.ignore": "If you did not expect this message, you can ignore it.",
  },
};

function wording(
  catalog: EmailCatalog,
): (key: EmailKey, params?: Record<string, string | number>) => string {
  return (key, params = {}) =>
    String(
      new IntlMessageFormat(catalog.messages[key], catalog.language, undefined, {
        ignoreTag: true,
      }).format({ product: PRODUCT_NAME, ...params }),
    );
}

/**
 * Resolves a path against the admin origin and refuses anything that would leave it, so a
 * link can never be pointed at another host.
 */
export function adminLink(linkBaseUrl: string, pathAndQuery: string): string {
  if (!pathAndQuery.startsWith("/") || pathAndQuery.startsWith("//")) {
    throw new Error("adminLink takes a path on the admin origin");
  }
  const base = new URL(linkBaseUrl);
  const url = new URL(pathAndQuery, base);
  if (url.origin !== base.origin) throw new Error("adminLink resolved off the admin origin");
  return url.href;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * The link is the only variable content: no name, address, workspace or password reaches the
 * body, so a forwarded or intercepted message discloses nothing the link itself does not.
 */
export function signInLinkMessage(
  to: string,
  purpose: SignInLinkPurpose,
  link: string,
  catalog: EmailCatalog = EMAIL_CATALOG,
): MailMessage {
  const say = wording(catalog);
  const intro = say(`signIn.${purpose}.intro`);
  const action = say(`signIn.${purpose}.action`);
  const expiry = say("signIn.expiry", { hours: SIGN_IN_LINK_TTL_HOURS });
  const ignore = say("signIn.ignore");
  const text = [intro, "", say("signIn.actionLine", { action }), link, "", expiry, ignore, ""].join(
    "\n",
  );
  const href = escapeHtml(link);
  const html = [
    "<!doctype html>",
    `<html lang="${escapeHtml(catalog.language)}"><body>`,
    `<p>${escapeHtml(intro)}</p>`,
    `<p><a href="${href}">${escapeHtml(action)}</a></p>`,
    `<p>${escapeHtml(expiry)}<br>${escapeHtml(ignore)}</p>`,
    "</body></html>",
    "",
  ].join("\n");
  return { to, subject: say(`signIn.${purpose}.subject`), text, html };
}
