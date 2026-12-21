---
"create-qcms-app": minor
---

Scaffold the report-only nonce style policy (issue #1575). The generated portal and admin
send `Content-Security-Policy-Report-Only: style-src 'self' 'nonce-<n>'; style-src-attr
'unsafe-inline'` beside the unchanged enforced policy, with the nonce `script-src` already
uses. Both layouts give their inline `<style>` elements the nonce and carry a
`<meta property="csp-nonce">` for React Aria's run-time styles; the admin proxy now hands
the nonce to its layout as `x-nonce`, its condition JSON editor nonces CodeMirror's styles,
and it answers an unknown address with its own not-found page instead of Next's built-in
one. An inline `<style>` an adopter adds needs the nonce too; a `style` attribute needs
nothing.
