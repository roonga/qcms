---
"create-qcms-app": patch
---

The scaffolded admin names the product through one `PRODUCT_NAME` constant: every catalogue string that said QCMS now carries a `{product}` placeholder that `t()` fills.
