---
"create-qcms-app": patch
---

Six admin defects, all mirrored into the scaffolded admin.

- The assist relay derives its edit ops and outcomes from the panel's own wire mirrors, so an
  appearance edit-result turn reaches the API instead of being dropped (issue #1455).
- A card whose run is still going is kept when a new proposal arrives, and a run addresses its
  own card, so neither its record nor the arriving card is lost (issue #1446).
- Registering an accept cancels an armed autosave timer, so a user edit made while the accept
  was in flight can no longer save under the proposal's token (issue #1376).
- The assistant dock names what a screen is about rather than showing its id: a workspace by
  its name, and a form the way its own area names it, by draft title in the Forms area and by
  slug in Operations. The chip can no longer push the panel's controls past the window
  (issue #1476).
- The admin has an error boundary at the shell and above it: a failed session read keeps the
  product's own page and offers a retry (issue #1453).
- `password-refusal.ts` drops a lint directive the rule no longer needs (issue #1537).
