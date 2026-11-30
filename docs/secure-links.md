# Secure links - token format (task 010)

**Source of truth for the wire format** of qcms compact tokens and the secure-link
purpose built on them. Implementation: `packages/core/src/compact-token.ts` and
`packages/core/src/secure-link.ts` (`@roonga/qcms-core`). Design authority:
`SECURITY_DESIGN.md` §2.2 (SEC-2) and §4 (SEC-7), `ARCHITECTURE.md` §7.

## Compact tokens

A qcms **compact token** is a minimal signed-claims string:

```
base64url( canonicalJson( claims ∪ { purpose } ) ) "." base64url( HMAC-SHA256 signature )
```

- **Two segments**, separated by a single `.` - payload, then signature. There is
  no header segment: the algorithm is fixed (HMAC-SHA256), so nothing is
  negotiable and there is no `alg`/`none` attack surface. This is deliberately a
  hand-rolled JWT-like shape, not a JWT library - mainstream JWT libraries pull
  Node-only dependencies (`node:crypto`, `Buffer`), which would break the
  kernel's fetch-purity (R4), and ship algorithm agility the SEC-7 inventory
  forbids.
- **Payload** = the claims object plus a reserved `purpose` claim, serialized
  with the package-wide canonical JSON (sorted keys - signing is deterministic
  regardless of claim order), UTF-8 encoded, base64url (unpadded).
- **Signature** = HMAC-SHA256 over the UTF-8 bytes of the _encoded payload
  segment_, base64url (unpadded). Computed and verified with WebCrypto
  (`crypto.subtle`) only - runs identically in Node and edge runtimes.
  Verification uses `crypto.subtle.verify`, which compares in constant time;
  digest bytes are never compared manually.

### Purposes (SEC-7)

Every token carries a `purpose` claim inside the signed payload:

| Purpose   | Token              | Claims                                    | Keys env            | Task |
| --------- | ------------------ | ----------------------------------------- | ------------------- | ---- |
| `link`    | Secure link        | `{ formId, linkId, expiresAt, oneTime? }` | `QCMS_LINK_KEYS`    | 010  |
| `session` | Respondent session | `{ sessionId }`                           | `QCMS_SESSION_KEYS` | 018  |

Each purpose has its **own key list**; verification also demands an exact
purpose match (`WRONG_PURPOSE` otherwise). The two controls hold independently:
even if an operator reuses one key for both purposes, a session token can never
pass link verification or vice versa.

### Standard claims

- `purpose` _(required, machinery-written)_ - one of the purposes above.
  Callers never set it; `signCompactToken` throws if claims carry one.
- `expiresAt` _(optional at the generic layer; required for links)_ - ISO 8601
  UTC datetime. A token is valid strictly **before** `expiresAt`; at or after
  it, verification fails `EXPIRED`.

## Secure links (`purpose: "link"`, SEC-2)

Claims (Zod schema `LinkClaims` is the source of truth):

| Claim       | Type                  | Meaning                                                                           |
| ----------- | --------------------- | --------------------------------------------------------------------------------- |
| `formId`    | `frm_…` branded ID    | The single form this link opens                                                   |
| `linkId`    | `lnk_…` branded ID    | The minted-link row, so storage can revoke and enforce one-time use (013/018)     |
| `expiresAt` | ISO 8601 UTC datetime | Hard expiry; valid strictly before this instant                                   |
| `oneTime`   | boolean, optional     | Single-use marker; carried for the verifier, _enforced_ by the `secure_links` row |

API (`@roonga/qcms-core`):

- `mintSecureLink(payload, key)` → token string. Key = the **first** entry of
  the deployment's link-key list.
- `verifySecureLink(token, keys, now, expectedFormId?)` → `Result<LinkClaims,
LinkError>` with typed failures, checked in order: `MALFORMED` (not two
  base64url segments / not JSON / not valid claims) → `BAD_SIGNATURE` (no key
  verifies) → `WRONG_PURPOSE` (cross-purpose token) → `EXPIRED` →
  `WRONG_FORM` (only when `expectedFormId` is passed).

A verified signature is **never sufficient on its own**: the API must also
consult the `secure_links` row for revocation and atomic one-time consumption
(018). Verifying a link mints a session; from then on the session token is the
credential (SEC-2).

**The environment is on that row and never in the token** (ADR-40, Q21, task 066). A link
belongs to exactly one environment, and the claims above are unchanged - nothing was added
to the signed payload, so a leaked token still discloses nothing about where it leads. What
names the environment is the **address**: `/l/<token>` is `prod`'s and `/<env>/l/<token>` is
every other environment's, so a test invitation reads as non-production before anybody
clicks it (Q16). Redemption checks the two against each other and **refuses a token
presented under the wrong prefix** - a `404`, raised before the link's own state is read
and before anything is spent, naming no other environment. `data_<env>.sessions` carries a
composite foreign key into `(link_id, environment)` underneath that check, so a link minted
for one environment cannot start a session in another however the request arrived.

Secure links are the sole, deliberate case of a token appearing in a URL
(SEC-8), mitigated by expiry plus that server-side row.

## Key material and rotation (SEC-7)

Keys are supplied by the shell from `QCMS_LINK_KEYS` (task 024) - the kernel
only consumes `CryptoKey`s, imported via `importCompactTokenKey` (raw bytes →
non-extractable HMAC-SHA256 key; minimum **32 bytes**, generate with
`openssl rand -base64 32`).

Rotation model - _first entry signs, all entries verify, tried newest first_:

1. Generate a new key and **prepend** it to the key list; restart/redeploy.
   New links are now signed with the new key; outstanding links still verify
   against the old key further down the list.
2. Keep the old key listed until every token signed with it has passed its
   expiry (for links: the longest `expiresAt` you minted).
3. Drop the old key from the list. Anything still signed with it now fails
   `BAD_SIGNATURE` - which is the point.

Compromise response is the same procedure without step 2's grace: drop the
compromised key immediately and accept that outstanding links die; re-mint.

## Admin operations (task 024)

Authors mint, list, and revoke links from the admin surface (all routes carry
the `links:mint` SEC-5 scope, inert at launch; guarded by the internal
service-token gate and admin-auth - a public-only process has no admin group, so
these paths 404, ADR-09):

| Route                                        | Body / effect                                                                                                                                                                                                       |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /admin/forms/:id/links`                | `{ environment, expiresAt, oneTime?, count? }` → inserts `secure_links` rows and mints a token per row with the **current** signing key (`QCMS_LINK_KEYS[0]`); returns `[{ linkId, environment, url, expiresAt }]`. |
| `GET /admin/forms/:id/links`                 | Lists **one environment's** links with derived `state` (`active` / `consumed` / `expired` / `revoked`) and the `consumedAt` / `revokedAt` / `createdAt` stamps.                                                     |
| `POST /admin/forms/:id/links/:linkId/revoke` | Sets `revokedAt`; 018 rejects the link thereafter. A link that does not exist **in this form and this environment**, or is already revoked, → 404.                                                                  |

- **`environment` is required on the mint and has no default** (Q19, task 066). A link
  belongs to exactly one environment, and the reasoning for refusing a default is precise:
  a script that omits the field and silently gets a **production** link is the failure that
  rule exists to prevent. The admin takes it from the global environment switcher, shows it
  in the dialog's title, restates it in the confirmation, and restates again what the API
  actually wrote. An environment this deployment does not serve → `400 UNKNOWN_ENVIRONMENT`.
- **The form must already be live in that environment** (issue #1323, Code Owner, 2026-11-16).
  A mint naming an environment with no release of the form → `409 FORM_NOT_RELEASED`, and no row is written.
  The refusal sits at the API rather than on the screen, because the admin screen and the assistant both reach the route and only one of them is a screen.
  What it prevents is a link that starts working by itself: an address handed out today would redeem the moment any version reached that environment, so it is a standing credential for a version nobody chose to put there.
  A **closed** environment is deliberately not refused. The release exists and the version is decided, and a respondent following the link is told the form is closed rather than being let in.
  The admin screen withholds the create-links control in the same case and says why, but the API is the authority.
- **Every route is form-scoped** (#478) **and environment-scoped** (task 066). Revoke
  carries the form segment, and the environment joins the same `where` clause, so a link
  minted for another form - or in another environment - matches no row and takes the same
  `404` an unknown link takes. Refusal falls out of the scoped query rather than an
  ownership comparison, so "not your form", "not this environment" and "no such link" are
  one code and cannot disagree. The listing is scoped the same way, so the table an
  administrator reads and the rows they can act on are one environment's.
- **Link URL format:** `${QCMS_PORTAL_BASE_URL}/l/<token>` for `prod` and
  `${QCMS_PORTAL_BASE_URL}/<env>/l/<token>` for every other environment (Q21). The
  portal's `/l/` entry redeems the token by calling `POST /sessions/link { token }` at its
  own environment's API surface (018, task 066). The base URL is validated at boot
  (`config.portalBaseUrl`, an absolute http(s) URL); a non-prod environment may also be
  served on a hostname of its own, which is ingress configuration and not something the
  mint can know, so the prefix is what a minted URL carries.
- **Batch cap:** `count` defaults to `1` and is capped at **100**
  (`MAX_LINK_BATCH`); a larger `count` is rejected `400` before any row is
  written. Batch generation shares one imported signing key across the batch.
- **Expiry:** `expiresAt` must be a future ISO datetime (checked against the
  request clock); a past/invalid expiry → `400`.

### Rotation runbook (operational - newest signs, all verify)

`QCMS_LINK_KEYS` is a comma/whitespace-separated list; **the first entry signs
new mints, every entry verifies** (010). To rotate:

1. Generate a new key (`openssl rand -base64 32`) and **prepend** it:
   `QCMS_LINK_KEYS="<new>,<old>"`. Redeploy. New links now sign with `<new>`;
   links already minted under `<old>` keep verifying because `<old>` is still in
   the list. (Proven by the 024 rotation test: a token minted under the old key
   still starts a session after the prepend.)
2. Keep `<old>` listed until every link signed with it has passed its longest
   `expiresAt`.
3. Drop `<old>`. Anything still signed with it now fails `BAD_SIGNATURE` - the
   point of rotation. For a **compromise**, skip step 2's grace: drop the
   compromised key immediately, accept that outstanding links die, and re-mint.

## Non-goals (explicit)

- **No PII in tokens, ever** (SEC-2). Claims are opaque branded IDs and an
  expiry - never names, emails, answers, or anything derived from respondent
  data. The payload segment is _encoded, not encrypted_: anyone holding a link
  can decode and read its claims.
- **No revocation by signature.** Revocation, one-time consumption, and usage
  accounting live in storage (`secure_links`, tasks 013/018), not in the token.
- **No key generation or storage in the kernel** - the shell owns key material
  (task 024); rotation runbooks land in `docs/operations.md` (036).
- **No algorithm agility.** HMAC-SHA256 only; there is no header and no `alg`
  claim, and there never will be one short of a superseding SEC decision.
- **No OTP/social respondent identity** - Phase 4, behind the same seam.
