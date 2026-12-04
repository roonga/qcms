# 110 - Theme derive route and the SEC-18 fetcher

**Stage:** 9 (Phase 4) · **Apps/packages:** `apps/api` · **Depends on:** 107, 109
**References:** `plan/agent-builder-decisions.md` (A4, Q7, Q19, Q20, Q21, "Security review requirements": SEC-18 fetcher; "Required tests": Fetcher, Flag off) · SEC-18 (written by 106) · `docs/WORKSPACE_ACCESS.md` sections 3, 11 and 14 (criterion 119) · `plan/work-order-sequence.md`

## Context

The only outbound fetch the builder makes. `apps/api/src/features/webhooks/ssrf.ts` checks literals and pins no DNS answer, so nothing there is reused: the `BrandFetcher` port is new and is held to SEC-18 line by line. The user types the URL; the model never supplies it.

## Deliverables

- `POST` derive route on a workspace: Edit forms in that workspace; behind its own `QCMS_FLAG_*` flag, off by default and separate from the agent flag (Q20); optional operator egress allowlist or proxy; never the webhook `allowPrivate` switch.
- The `BrandFetcher` port and its hardened implementation:
  - every A and AAAA record checked, `::ffff:` mapped and NAT64 forms included; refused if any record is private;
  - connection to the pinned IP with SNI and certificate checks for the host;
  - https on port 443 only; userinfo in the URL refused;
  - exactly one same-site redirect (same registrable domain), fully re-validated; a cross-site redirect refused (Q19);
  - content-type allowlist confirmed by magic-number sniff; caps on decompressed bytes, image pixels, time and total size; the logo re-encoded;
  - each subresource (CSS, logo) through the same guard; no cookies sent;
  - one uniform error for every refusal, so the route is no port-scan oracle.
- Derive output: 107's derivation over the fetched colours and faces, as a strict schema of hex colours and registry enums, no free strings, no title or alt text (Q21). No page text and no logo bytes go to the model provider. PDF deferred.
- Colour choice is by role, not by frequency (issue #1495). A colour painted as `background` or `background-color` on a header, nav, button or call-to-action selector outranks the `color` of body text and links, which is the colour most sites repeat most; the page's own `theme-color` and the dominant chromatic colour of the fetched logo weigh beside the stylesheet, and neutrals stay excluded. The route answers the best three to five as ranked `candidates`, with the first in `palettes`. `apps/api/src/features/workspaces/brand-fetcher/css-colors.ts` holds the scoring and `css-colors.test.ts` the fixtures, a CommBank-shaped stylesheet among them, where the brand yellow has to beat a link blue that outnumbers it ten to one.
- The face is the heading face where the site sets one, read from `h1`, `h2`, `h3` and plainly named heading classes before the root rule, and matched to the nearest face the registry carries by `matchFaces` rather than falling to System (issue #1495). `faceCandidates` and `faceMatch` ride in the strict result as enums; the name the site asked for is a string the page wrote, so it travels beside `derived` as `siteFont`, held to its own grammar, and `deriveTheme` still answers nothing a page wrote (M1).
- `POST /workspaces/{id}/themes/palette` turns colours an author chose into the same strict result: four readable palettes and the correction report, with no outbound fetch, no address, no logo and nothing stored. It is outside SEC-18 and mounted whatever the flag says, which is what lets a candidate swatch, an adjusted colour and a palette a browser read from a screenshot be previewed before the author confirms them.
- The same decoder runs on a hand-uploaded logo: the theme logo upload route decodes, applies the pixel cap and re-encodes, so a hand upload and a derived logo get the same SEC-18 treatment (Code Owner, 2026-11-16; task 109 ships the upload with a magic-number sniff and a byte cap only).
- Rate limit per user and workspace; one access-audit row per fetch, with the source host (spec section 11).
- A fake `BrandFetcher` and a local fixture server for tests and for 117's Playwright run.
- Config parsing in `apps/api/src/config.ts`; `route-policy.ts` row; SEC-3 §3.2 row; OpenAPI.

## Exit criteria

Spec criteria owned: **119**. This task owns that and no others.

- Every SEC-18 line has a named test.

## Required tests

- Fetcher (X1): DNS rebinding between check and connect; mixed public and private records; a private record in mapped and NAT64 forms; redirect refused with no redirect allowed, cross-site redirect refused, one same-site redirect re-validated and a second refused; oversize body; slow body; gzip bomb; wrong content type; SVG or polyglot logo; port other than 443; userinfo; every refusal byte-identical.
- Flag off: with the agent flag on and the SEC-18 flag off, the derive route is 404.
- Authorisation: derive refused for everyone but an Edit forms holder of that workspace; each fetch writes one audit row (criterion 119).
- Output schema: a derive result with a free string fails the schema.
- Matrix rows (M) for the route.

## Files and areas

`apps/api/src/features/workspaces/` (derive route), `apps/api/src/features/workspaces/brand-fetcher/` (new port, implementation, fake), `apps/api/src/config.ts`, `apps/api/src/features/membership/route-policy.ts`, `apps/api/e2e/security/`, `docs/SECURITY_DESIGN.md` (§3.2 row), `docs/openapi/admin.json`, `packages/create-qcms-app/templates/` (env sample).

## Migration

None (108 adds the audit kind).

## Gates

V, D, E, M (`plan/work-order-sequence.md`, Gates).

## Review

Fable first round (outbound fetch, SEC-18); Sonnet delta.

## Design gate

None. No UI.

## Out of scope

The `theme.derive` action kind, card and derive flow (117). Operator docs for the flag and egress (121).

## Sources

Checked while building, each behaviour the fetcher relies on also pinned by a test:

- Node.js `dns.promises.Resolver` (`resolve4`, `resolve6`, the `timeout` and `tries` options, `cancel()`): https://nodejs.org/api/dns.html#class-dnspromisesresolver
- Node.js `tls.connect` (`servername` is sent as SNI and is the name `checkServerIdentity` verifies): https://nodejs.org/api/tls.html#tlsconnectoptions-callback
- Node.js `http.request` (`createConnection` is used only when no `agent` is given; `agent: false` opens its own socket, measured): https://nodejs.org/api/http.html#httprequestoptions-callback
- Node.js `zlib` streaming decompressors: https://nodejs.org/api/zlib.html
- `ipaddr.js` range names (`unicast`, `ipv4Mapped`, `rfc6052`, `6to4`, `teredo`): https://github.com/whitequark/ipaddr.js
- `tldts` `getDomain` with `allowPrivateDomains` for the registrable domain: https://github.com/remusao/tldts
- WHATWG MIME Sniffing, the HTML signature table: https://mimesniff.spec.whatwg.org/#identifying-a-resource-with-an-unknown-mime-type
- `pngjs` (its non-interlaced inflate is bounded by the size of the last IHDR it reads, and the interlaced path is not bounded, so the chunks are walked for exactly one IHDR, interlaced PNGs are refused and the image data is pre-inflated with `maxOutputLength`): https://github.com/pngjs/pngjs
- Node.js `zlib.inflateSync` `maxOutputLength`: https://nodejs.org/api/zlib.html#class-options
- `jpeg-js` `maxResolutionInMP` and `maxMemoryUsageInMB`: https://github.com/jpeg-js/jpeg-js
- WebP is not accepted (Code Owner, 2026-11-16): the only maintained pure decoder found, `@jsquash/webp` 1.5.0, reports libwebp 1.1.0, older than the CVE-2023-4863 fix in 1.3.2.
- `sharp` was not used: its `libvips` binaries are LGPL-3.0, which `check:licenses` refuses, and the lockfile already ignores it as an optional dependency.
- OWASP Server-Side Request Forgery Prevention Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html
