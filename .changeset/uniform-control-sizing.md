---
"@roonga/qcms-ui": patch
"create-qcms-app": patch
---

Draw every one-line respondent field at exactly `--space-control-h`. A date was 10px taller than
the token, and text, number and dropdown fields outgrew it at Compact. Hosts that override the
token keep the same control over the height.
