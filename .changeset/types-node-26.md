---
"@roonga/qcms-a2ui-compiler": patch
"@roonga/qcms-core": patch
"@roonga/qcms-csv": patch
"@roonga/qcms-db": patch
"@roonga/qcms-observability": patch
"@roonga/qcms-ui": patch
"create-qcms-app": patch
---

Dependency maintenance. No source in these packages changed and their public APIs
are identical; only the development range below moved, to match the Node 26 floor.

Development ranges, which reach no consumer:

- `@types/node` ^24.19.2 to ^26.6.12 (devDependencies)
