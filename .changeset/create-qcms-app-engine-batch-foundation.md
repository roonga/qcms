---
"create-qcms-app": patch
---

Mirror the phase-4 engine batch's foundation into the scaffolded apps (task 123).

A scaffolded API pins `@roonga/qcms-a2ui-compiler` 0.4.0 and names the step each Submit
refusal belongs to in its 422 detail; a scaffolded portal lands the respondent on that
step, on the scripted path and on the whole-step POST alike, instead of returning a step
that re-renders in silence.
