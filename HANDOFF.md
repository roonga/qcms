HANDOFF: AWAITING-HUMAN provide a Node 26 toolchain in the Linux gate environment, then run the gates and the six-width walkthrough

## Why

- The repository floor is `engines.node >= 26` (Code Owner, issue #1501; landed in #1502) and `.nvmrc` is `26`.
- The Linux worktree used for the Linux gates carries Node 24.21.0, so `pnpm verify`, the forced Docker-backed run and `verify:browser:detached` all refuse by design before doing any work, and a result from a lower Node is not evidence (`docs/DEVELOPER_GUIDE.md`, "the gates refuse a Node below the floor").
- Installing Node 26 needs either a password-less `sudo` the environment does not grant or an approved user-local install, so this lane could not raise it.

## Implementation state: complete, ungated

Every deliverable of the four issues is implemented and committed. Nothing is known to be unfinished in code.

- **#1321** My account board layout, Replace second factor, Sign out other sessions, with `POST /admin/me/two-factor/replace` and `POST /admin/me/sessions/revoke-others`.
- **#1372** Second factor and Sessions cards, password-reset copy of its own, claim copy for the reactivation and factor-reset states. The shared Account rail over My account and My access already shipped with #1318; only its end-to-end cover is extended here.
- **#1319** Claim screen and email copy per link purpose, a factor-only reset that asks for the current password once, and `CLAIM_PASSWORD_INCORRECT` with its own spent-link message.
- **#1088** Client-side sign-in that keeps the address on a refusal, stated password rules on all three screens that take a password, a grouped and copyable setup key, QCMS-generated recovery codes over Crockford base32, the Account panel summary, and the harness printing the credentials path rather than the password.

## What is left

1. `pnpm verify`.
2. `pnpm exec turbo run test --force`, confirming the Docker-backed tests executed rather than replayed. The API changed, so this is required.
3. The browser gate, detached and never beside the forced run: `QCMS_PORT_SEAT=<n> pnpm verify:browser:detached`, then `pnpm verify:browser:wait <dir>` again while it exits 75.
4. The six-width walkthrough of the changed screens, then `ready for walkthrough` to the conductor. No PR opens before the conductor's walkthrough passes.

`pnpm check:all` passes, all 27 checks, including template sync and the dead-i18n-key scan. It ran on Node 24, so treat it as a smoke signal and not as a gate.

## For the reviewer

- `#1088` asks for Playwright cover of "failed sign-in keeps the email". It is covered in jsdom instead (`apps/admin/app/sign-in/page.test.tsx`, "stays on the page, keeps the address"), which is the highest layer that reaches the client-side submit without a browser. Confirm that substitution or add the Playwright case.
- `#1088` asks for rejection sampling over the recovery-code alphabet. `apps/api/src/features/auth/recovery-codes.ts` does not reject: 256 is a whole number of 32-symbol alphabets, so folding a drawn byte is already uniform, and a test pins that ratio so another alphabet size would fail.
- Neither API route takes a password. The reasoning for each is in its own route description in `apps/api/src/features/accounts/me-route.ts`, and the claim link's purpose-carrying change is recorded in the claim section of `docs/SECURITY_DESIGN.md`.
