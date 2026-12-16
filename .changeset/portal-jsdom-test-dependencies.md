---
"create-qcms-app": patch
---

Mirror the portal's new jsdom test dependencies into the scaffolded manifest.

`apps/portal` gained a jsdom Vitest project, so its manifest now carries
`@testing-library/dom`, `@testing-library/react` and `jsdom`, and the generator stamps those into
the scaffolded portal exactly as it already does for the admin. The runner configuration itself
stays out of the scaffold, as it does for every other app.

The scaffolded portal's `tsconfig.json` gains `allowImportingTsExtensions` as well, which the
scaffolded admin's already carries, so the two apps keep identical compiler options.
