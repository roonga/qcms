# qcms-portal

The respondent portal (Next.js App Router): fast SSR pages for the devices that
open secure links, hydrating into the shared `@roonga/qcms-ui` renderer. Task 029.

## Architecture (ADR-26, R2)

- **SSR-first, fetch-only.** Pages fetch the current step + flow projection
  server-side, so the first paint is real content. No client data library at all
  (ADR-26 rules one out on both surfaces: the admin reads through server
  components and mutates through Server Actions). Minimal client state: the flow
  page hydrates to post answers per question and re-render branching.
- **Strict BFF (R2).** Route handlers under `app/**/route.ts`, the modules in
  `lib/server/`, and since task 073 **one Server Action** do proxy + session +
  credential duty ONLY: they attach the SEC-4 internal token and the session
  bearer, forward to the internal API, and shape the result. The action is
  `app/s/[sessionId]/roster-action.ts`, the no-JS Add and Remove of a repeating
  group (ADR-43 as amended): it exists because a Server Action is the only thing
  in Next's App Router that answers a POST with the page it was posted from,
  which is what carries a respondent's typed values back without a cookie. It is
  held to the same rules as a route handler, SEC-9's origin belt included
  (ruling R-B2), and `scripts/check-origin-guards.test.ts` enumerates it while
  `lib/server/origin-guard.test.ts` drives it with a refused request.

  They perform no rule evaluation and no validation authority (that is the API's,
  always). The portal imports nothing from `@roonga/qcms-core` (asserted by
  `lib/server/r2-import-surface.test.ts`). The internal API base URL and internal
  token are server-only (`lib/server/config.ts`).

- **Session token.** Held only in an httpOnly, SameSite cookie, one per
  environment and form (`qcms_session_<environment>_<form key>`, SEC-2), never in
  client JS; secure in production (`lib/server/cookie-options.ts`). The
  client hydration talks to same-origin BFF proxy routes so the token never
  leaves the server.
- **Security headers.** `proxy.ts` (the Next 16 file convention that replaced
  `middleware.ts`) sets a per-request CSP with a nonce for
  the inline theme script (never `'unsafe-inline'` for scripts). The Turnstile
  origin is admitted to the CSP ONLY when the challenge flag is on (SEC-9,
  `lib/server/csp.ts`). No CORS headers, ever (same-origin BFF).

## Routes

| Path                      | Purpose                                                          |
| ------------------------- | ---------------------------------------------------------------- |
| `/f/:formSlug`            | Anonymous entry; Start POSTs to `/f/:formSlug/start`             |
| `/f/:formSlug/start`      | BFF: start session, set cookie, redirect to flow                 |
| `/l/:token`               | BFF: verify secure link, redirect to flow or `/link-error`       |
| `/l/:token/choose`        | A reusable link's own session held here: Continue or Start again |
| `/l/:token/start-again`   | BFF (POST): start a new session from a reusable link             |
| `/s/:sessionId`           | SSR flow page (real step content), hydrates for answering        |
| `/s/:sessionId/answers`   | BFF proxy: submit one answer, return re-evaluated step           |
| `/s/:sessionId/submit`    | BFF proxy: submit session, store receipt, go to `/done`          |
| `/logo/:key`              | BFF: serve a stored appearance logo from this origin             |
| `/done`                   | Completion receipt (submittedAt + contentHash)                   |
| `/link-error`, `/expired` | Friendly typed-error pages                                       |

## Theming (ADR-30): managed themes over a four-group token contract

Presentation is **configuration**, not a code change. A deployment picks one of
the predefined themes and a corner preset from the environment, and the root
layout stamps them onto `<html>` during SSR:

| Variable              | Values                                      | Meaning             |
| --------------------- | ------------------------------------------- | ------------------- |
| `QCMS_PORTAL_THEME`   | `slate` (default) `harbor` `sand` `plum`    | which palette       |
| `QCMS_PORTAL_CORNERS` | `subtle` (default) `sharp` `rounded` `pill` | corner preset       |
| `QCMS_PORTAL_MODE`    | `auto` (default) `light` `dark` `hc`        | default colour mode |
| `QCMS_PORTAL_FONT`    | `system` (default) or any registry key      | default font        |
| `QCMS_PORTAL_FONTS`   | registry keys, comma/space separated        | the offered subset  |

Every theme is authored in Light and Dark, and ships its own **light** and **dark**
high-contrast palettes in full, every colour token in each, with body text at 7:1
(ADR-30 as amended by agent-builder Q5). `?mode=light|dark|hc` and the `qcms-theme`
cookie override the configured default.

### Per-form appearance, and what the respondent decides

A form version may carry its own appearance: palettes, logo, face, corners, density,
progress mode, page tint and a base text size. A step page and the completion page render
the appearance of the version the session is **pinned** to, so a later publish, or a
workspace theme changed or deleted after publish, never reaches a respondent mid-session
(ADR-07). The root layout reads it from the session's status and writes it onto `<html>`
in the first byte, as `data-qcms-form-appearance` plus a nonced `<style>` holding the four
palettes; a version with no appearance keeps the deployment configuration above. A form
logo is served from the portal's own `/logo/:key`, so SEC-9's `img-src 'self'` is not
widened.

The header's **Appearance** disclosure is the respondent's own: mode (Light, Dark, High
contrast), a legibility face from the deployment's curated registry plus the form's own,
and text size at 100, 125, 150 or 200 percent. Each writes a cookie and a root class, so
there is no pre-paint flash and no JavaScript is required: without it the controls post a
form to `POST /appearance` and come back to the same step. Text size **compounds** with the
form's base, capped at 32 px, and the layout is proven to reflow at 320 px. Density is the
author's, not the respondent's. See "Per-form appearance" and "Respondent runtime controls"
in `docs/theming.md`.

The font registry (task 052) lives in `@roonga/qcms-ui` and is **entirely self-hosted**:
the `woff2` binaries are committed in the package, so no font selection causes an
external request and there is nothing for the CSP to allow. `QCMS_PORTAL_FONTS`
is the launch-time curation surface (`system` is always offered and cannot be
removed); the admin UI over the same setting is Phase-4. Adding or removing a
font is a one-entry change in `packages/ui/src/font-registry.ts`.

Deployment-specific values that no predefined theme offers go in the single
documented override file, `app/adopter-theme.css` (never `globals.css`, never a
component). The contract itself - the four token groups, the themes, the HC
layer, and how to add a theme - is documented in `docs/theming.md`.

## Environment

See `.env.example`. Server-only: `QCMS_API_BASE_URL`, `QCMS_INTERNAL_TOKEN`.
Optional challenge: `QCMS_FLAG_CHALLENGE_PROVIDER=turnstile` + `QCMS_TURNSTILE_SITE_KEY`.
Optional theming: `QCMS_PORTAL_THEME`, `QCMS_PORTAL_CORNERS`, `QCMS_PORTAL_MODE`,
`QCMS_PORTAL_FONT`, `QCMS_PORTAL_FONTS`.

## Progressive enhancement: no-JS submission (task 044)

The flow works with JavaScript disabled. The SSR paints a natively submittable
`<form method="post">` (the `@roonga/qcms-ui` renderer's opt-in native-submit mode): the
controls serialize their answers natively and a real submit control POSTs the
whole step to the BFF's `/s/:sessionId/step` route, which forwards each answer to
the API, and - once the API says the flow is ready - submits the session and
redirects to the receipt. Each step is a full page reload (classic
post/redirect/get); branching re-renders on the reload. On a validation failure
the step re-renders with the API's typed errors in the error slots.

When JavaScript runs, `ProgressiveStep` swaps the native form for the controlled
per-answer `StepFlow` after hydration, so exactly one form is live at a time (no
double-submit) and the JS experience is unchanged. The whole-step route stays a
strict proxy (R2): it maps form fields to canonical answers and forwards them; the
API remains the sole validation and rule authority.

**Two controls render differently on this path**, because their vendored rendering
keeps the form value somewhere a respondent without scripting cannot reach. A date
question renders one native `<input type="date">` (issue #920) and a number question
one native `<input type="number">` carrying the question's own name and its compiled
`min` / `max` / `step` (issue #18); the scripted render of both is unchanged, and no
vendored byte moved (ADR-22). A required multi-choice group renders its boxes without
the native `required` attribute, because HTML's encoding of a required group demands
every box and would make the step impassable; a blank group is reported by the server
after the round trip instead (issue #974). All three follow one principle, recorded by
the Code Owner on #974 (2026-09-19): **JavaScript is assumed, and the no-JS form is a
fallback that must work functionally, without rapid feedback.**

`docs/portal-constraints.md` is the authoritative statement of what that guarantees.

## Run the portal for the manual pass

To serve a real published form locally (for the task-030 manual screen-reader
pass, or just to click through the flow), run from the repo root:

```
pnpm dev:portal
```

This one command brings up the dev Postgres (`docker-compose.dev.yml`,
`QCMS_DB_PORT=7020`), migrates it, seeds and publishes the kitchen-sink form
(`frm_kitchen_sink`: every question type plus two branch rules) through the same
publish pipeline the e2e seed uses, then starts the API and this portal wired
together and waits until both are healthy. Seeding is idempotent. When ready it
prints the respondent URL:

```
http://localhost:7000/f/kitchen-sink
```

Open it, click **Start**, and walk the flow. Stop with **Ctrl+C** (stops the API
and portal); the Postgres container is left up. Remove it with:

```
docker compose -f docker-compose.dev.yml down
```

The internal service token is generated in memory per run and never written to a
file. Ports are overridable via `QCMS_DEV_PORTAL_PORT`, `QCMS_DEV_API_PORT`, and
`QCMS_DB_PORT`. See `docs/a11y-manual-pass-checklist.md` for the full pass script.

## Tests

- Vitest (below the browser): `lib/server/*.test.ts` cover the R2 import surface,
  cookie security, the SEC-9 CSP-by-flag, and the challenge flag.
- Vitest (rendered components): `*.test.tsx` run in jsdom with testing-library and
  the react-aria polyfills, under the `qcms-portal-dom` project
  (`vitest.dom.config.ts`, issue #907). The node project `qcms-portal`
  (`vitest.config.ts`) runs `*.test.ts`. Both share the `@/` alias, `pnpm test` here
  runs both, and the root `vitest.config.ts` names the dom project explicitly because
  its `apps/*` glob resolves one default-named config per directory.
- Playwright (browser e2e, ADR-23): `e2e/*.pw.ts` run against a composed API with
  a seeded insurance form. The root `playwright.config.ts` is the one browser-test
  config for the repo; 030-035 extend it.
