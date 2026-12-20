HANDOFF: BLOCKED admin items wait for PR 1578 to merge (issue 1525, Portal and admin UI batch)

## Done on this branch

- 1535: unchanged answer values append no row (API answer write), tests and e2e updated.
- 1539: the count refusal names its repeating group on both portal paths.
- 1024: derived refused share (about 0.18%) in SEC-9 and the operations runbook.
- 1534: already fixed by #1536; confirmed on a fresh dev stack.
- 1035: cut from the batch, held for a Code Owner ruling.

## Remaining, after PR 1578 merges

- Merge `origin/main` in with a plain merge commit; push plainly.
- Admin: 1386, 1405 item 1 (Refs), 1336 (viewer tombstone; revert the four #1333 spec opt-ins), 1537 item 1 plus riders, 1531, 1091, 1528, 1530, 1380, 1371, 1516.
- 1320 and 1579 under one prompt version bump; 1579 adds the local `form.startDraft` kind, a no-draft fact and an API refusal of edits while no draft is open.
- Six-width walk, Light and Dark; `pnpm verify`; changed specs with `--repeat-each=10`.
