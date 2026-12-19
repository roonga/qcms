---
"@roonga/qcms-ui": patch
"create-qcms-app": patch
---

Move the jsdom test environment from `^30.1.3` to `^31.3.0`.

- `@roonga/qcms-ui`: a `devDependencies` change only; the runtime, API and rendered output are unchanged.
- `create-qcms-app`: the scaffolded admin and portal `devDependencies` carry the same bump.
- jsdom 31 computes styles with a new CSS engine: `getComputedStyle` substitutes `var()` and an unset shorthand such as `border-radius` reads its initial value (`0px`) instead of `""`.
