HANDOFF: AWAITING-HUMAN Code Owner ruling: `next dev` cannot run silent under the style nonce (issue 1575)

## State

- Work in progress for issue 1575 PR 1 (report-only style policy). Not ready for review.
- Both proxies send `Content-Security-Policy-Report-Only: style-src 'self' 'nonce-<n>'; style-src-attr 'unsafe-inline'` beside the unchanged enforced policy.
- Nonce on every server-rendered `<style>` (both no-JavaScript rules), `<meta property="csp-nonce" nonce>` in both layouts, the admin proxy forwards `x-nonce`, CodeMirror gets `EditorView.cspNonce`.
- `apps/portal/e2e/support/gates.ts` has an auto fixture that fails a test on any style-directive `securitypolicyviolation`, or Chromium's console line for one (no-JavaScript pages), in every context the test opens.
- Not done: SEC-9, template mirrors (`pnpm check:templates` fails until regenerated), changeset, walkthrough.

## Why it stopped

- Under `next dev`, Next.js 16.4.6's own dev tools (`next/dist/compiled/next-devtools`) insert un-nonced `<style>` elements into their shadow root. The bundle sets `__webpack_require__.nc = void 0`, so no app code can nonce them, and `devIndicators: false` (already set in the admin) does not stop them.
- Every browser spec served by `next dev`, which is the default and CI's, fails on those reports. Production builds (`QCMS_HARNESS_BUILD=1`) of the same specs report none.
- The ruling sends this case back to the Code Owner.
