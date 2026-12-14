HANDOFF: AWAITING-HUMAN Code Owner ruling on whether the claim screen may read a link's purpose before the link is spent

## What is blocked

`apps/admin/e2e/account-claim.pw.ts:62`, "an unknown token is refused with the same
answer", fails on this branch, and it fails for a reason rather than for load. It was
confirmed on a quiet host (load 1.73 over 24 cpus) as well as on a busy one.

The test encodes a control `docs/SECURITY_DESIGN.md` states in the claim section:

> A refusal is the same value-free answer for a token that is unknown, used, expired,
> superseded, issued for a different purpose, or held against an account that cannot be
> claimed, so a caller holding a token learns nothing else about it. The route needs no
> limiter of its own for the same reason.

`POST /api/auth/claim/context`, added by this branch so the screen can ask only for the
password a factor-only reset kept, answers 200 with the purpose for a live claimable link
and 400 `CLAIM_LINK_REFUSED` for everything else. Its refusal is uniform across all the
listed cases, so it leaks nothing about which of them applies. What it does newly reveal is
live against not live, and it reveals that without spending the link. Before, that answer
cost the caller the one link they held.

Two things make this a ruling rather than a defect to fix in place:

1. The second sentence of the control. The route carries no rate limiter, and the design
   says it needs none *because* a caller learns nothing without spending the link. The
   probe is therefore unmetered as well as free.
2. This branch rewrote the neighbouring test that encoded the same control. The commit
   turned "the spent link is refused on a second use" into "the spent link is refused on
   arrival, before a password is typed into it". That change asserts the weaker behaviour
   instead of reporting it, which is the step that should not have been taken alone. The
   unknown-token test was left untouched and is what caught it.

## Options

**A. Carry the purpose in the link, signed, and delete the endpoint.** The screen renders
from the URL with no server call, so an unknown, tampered or spent token is discovered only
at submit, exactly as before. Keeps the documented invariant whole and removes an
unauthenticated endpoint rather than adding one. Costs a token format change in
`apps/api/src/features/accounts/tokens.ts`, every link-minting path and its tests, a longer
emailed URL, and a line in `docs/SECURITY_DESIGN.md` describing the signed segment.

**B. Keep the endpoint and answer "set" for anything it cannot resolve.** An unknown token
then draws the same screen a creation link draws. This does not close the leak: a live
factor-only reset still has to answer "verify" to do the job it exists for, so a "verify"
answer still proves the link is live. B costs most of A's work and leaves a partial oracle.

**C. Accept the probe and write it down.** Keep the code as built, amend the claim section
of `docs/SECURITY_DESIGN.md` to say the purpose is readable before the spend, and add a
rate limiter to the route, since the sentence excusing its absence no longer holds. Update
the unknown-token test to the new behaviour as part of the same change.

**Recommendation: A**, with C as the fallback if the Code Owner judges a free liveness
probe on a 256-bit token acceptable. B is not recommended. Whichever is chosen, the
rewritten spent-link test should be revisited in the same change.

## State of the branch

Everything else is finished and green.

- `pnpm verify`: green apart from one Docker container-bind timeout under host contention,
  re-confirmed green by the forced run below.
- `pnpm exec turbo run test --force --filter=qcms-api`, three rounds: `EXIT=0` each,
  175 of 175 files, `Cached: 0 cached, 7 total` each round.
- Browser gate, detached on seat 3: 881 passed, 4 failed. Two of the four were this
  branch's own defects and are fixed and re-confirmed green. One was host load and passes
  on a quiet machine. The fourth is the claim test above.
- The six-width walkthrough is done: 15 screens at 375, 639, 641, 1023, 1025 and 1280 px.

No PR has been opened.
