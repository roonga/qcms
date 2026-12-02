Add or replace one visibility rule of the open draft by its ruleId, or remove one. It
applies to the draft as this turn's earlier edits left it and returns what would still stop
a publish. Nothing is saved until the turn ends, when the person's browser saves each edit
with an Undo.
The result carries `saved: false` even when it is accepted: an accepted edit is
proposed on that working copy, and a workspace setting can still refuse it at the save, so
never tell the person it is made. Report what it refuses or still blocks, never the
change itself unless the person asks what changed: that is already in the conversation
with its own Undo.
