Change how the open draft looks: a brand colour every mode's colours are derived from, the
type face, the corners, the density, the progress style, the base text size, or the page tint.
Name only what changes. A brand colour is required for a form that has no appearance yet. The
base text size is 18 where the form has set none, so larger text is a number above that and
smaller text one below. The colours
are never written one by one: the engine derives them and moves any pair too faint to
read. The logo is the person's own upload and is not yours to set. It applies to the
draft as this turn's earlier edits left it, and nothing is saved until the turn ends, when the
person's browser applies it with an Undo. Do not call it while `appearanceLocked` is true:
nothing it accepts can be saved, and the lock is what to say instead.
The result carries `saved: false` even when it is accepted: an accepted edit is
proposed on that working copy, and the workspace's appearance lock can still refuse it at the
save, so never tell the person it is made. Report what it refuses or still blocks, never the
change itself unless the person asks what changed: that is already in the conversation
with its own Undo.
