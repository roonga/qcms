HANDOFF: AWAITING-HUMAN Code Owner ruling on how a second-factor replacement holds the new secret (PR #1551 blocking review finding)

## Where the branch stands

Green and pushed. `pnpm verify` EXIT=0 at this head. Everything in the review round of
2026-12-15 is addressed except the blocking finding, which cannot be fixed without a decision
that is the Code Owner's: every repair needs somewhere to hold the new factor's material until
it verifies, and the vendor has nowhere to put it.

## The defect, reproduced

An abandoned second-factor replacement locks the account out. The shipped path parks the
enrolled factor and then calls the vendor's enable in the same request, and that enable
overwrites the secret and the recovery codes together. Abandon at the enrolment screen and
neither the old authenticator, the old recovery codes nor the new codes get in. A sole Site
administrator is out of the installation.

Reproduced on 2026-12-15 against the branch: park through `POST /admin/me/two-factor/replace`,
then `POST /two-factor/enable`, then sign in and offer an old recovery code. The vendor answers
`401 {"code":"INVALID_BACKUP_CODE"}`. The old authenticator fails the same way, because sign-in
refuses TOTP while the row is unverified.

Pinned source, `better-auth@1.7.14`:

- `dist/plugins/two-factor/index.mjs:133` refuses an already-verified row before writing
  anything, so the first enable is a password proof that destroys nothing.
- `dist/plugins/two-factor/index.mjs:149-161` writes `secret`, `backupCodes` and
  `verified: false` in one update, so an enable over an existing row replaces both at once.
- `dist/plugins/two-factor/totp/index.mjs:148` refuses TOTP at sign-in while the row is
  unverified.
- `dist/plugins/two-factor/backup-codes/index.mjs:203-211` compares only against the row's
  current codes and does not consult `verified`.
- `dist/plugins/two-factor/index.mjs:341-347` is the plugin's own rate limit on
  `/two-factor/*`: window 10 seconds, max 3.

Official documentation, https://better-auth.com/docs/plugins/2fa, read 2026-12-15: the only
documented route for an enrolled authenticator is to disable the current one before starting a
new enrollment. No staged or pending secret is documented and there is no rotate flow. The docs
are silent on what enable does to an unverified row, so the park-then-enable mechanism this
branch relies on is undocumented vendor behaviour that a patch release could change.

The documented alternative is worse: disable clears `twoFactorEnabled`, which leaves the
account password-only for the length of the replacement.

## The decision

The vendor cannot hold a pending secret beside the live one. So the invariant the docs and
`me-route.ts` already promise needs somewhere of our own to hold the new material.

**Option A, recommended. A pending column pair of our own.** Add nullable `pendingSecret` and
`pendingSecretAt` to the two-factor table. The replace route proves the password with the
vendor's first enable, mints the new secret itself, stores it encrypted in `pendingSecret`, and
never calls the vendor's enable a second time, so the live secret, the live codes and `verified`
are untouched. The verify route checks the submitted code against `pendingSecret`, then in one
transaction moves it onto `secret`, clears the pending pair and records the spent step. New
recovery codes are minted after that through the vendor's own `generate-backup-codes`, so no
code in this repository has to reproduce the vendor's encoding of the codes column. An abandoned
replacement expires and changes nothing.

Cost: one migration, and the replacement stops going through the vendor's enable and verify.
Benefit: the invariant becomes structural rather than a sequencing trick, and two other findings
disappear with the park, namely the throttle edge below and the lockout-counter clearing below.
**This needs a migration, so it is a Code Owner call and nothing has been built.**

**Option B, no migration, partial.** Keep the park, but read the live `backupCodes` blob before
parking and write that exact blob back after the enable, so the old recovery codes survive an
abandoned replacement. The blob is carried verbatim, so no knowledge of the vendor's encoding is
needed. The old authenticator still does not work mid-replacement, so this satisfies the
recovery-code half of the promise and not the authenticator half.

**Option C, not recommended.** Show the new recovery codes before the new authenticator
verifies. It hands live codes to someone who has not proven they hold the new app, and it leaves
the old authenticator dead. Named only because it was raised and ruled out.

## Also waiting on that ruling

- **The throttle edge.** `/two-factor/*` allows 3 requests per 10 seconds and the replace route
  spends 2 per attempt, so two wrong passwords and then a right one leave the factor parked with
  no new secret minted, and the screen says only "Too many attempts". Under Option A there is no
  park and the edge does not exist, so the fix was not built.
- **A finding of my own, not in the review.** `unverifyAdminTwoFactor`
  (`packages/db/src/queries/auth.ts:162`) clears `failedVerificationCount` and `lockedUntil`, so
  anyone holding the account password can clear a second-factor lockout at will by asking to
  replace. Under Option A the park goes and so does this.
- **The false claims stay in place for now,** rather than being softened into something true
  while the code is wrong: `apps/api/src/features/accounts/me-route.ts:87-89`,
  `docs/WORKSPACE_ACCESS.md:134`, and the test named "an abandoned replace locks nobody out" at
  `apps/api/src/features/accounts/accounts.integration.test.ts`, which parks through the API
  alone and never makes the enable call. The fix makes them true. If the fix is deferred, they
  have to be corrected instead, which is a scope call.

## The pin to restore with the fix

This test was written, run, and taken back out of the tree so the branch could stay green. It is
the blocker's pin and belongs in the fix's commit, in the "two acts an account makes on itself"
describe in `apps/api/src/features/accounts/accounts.integration.test.ts`:

```ts
    it("leaves the old app and the old recovery codes working when a replacement is abandoned", async () => {
      const email = "own.abandoned.enrolled@example.test";
      const created = await createAccount(email);
      const password = freshPassword();
      const first = await finishClaim(created.token, password);
      const mine = await liveSessionTokenFor(created.userId);

      // The shipped path, unlike the parking-only case above: the BFF parks and then has the
      // vendor mint the new secret and codes in the same request.
      expect((await adminPost("/admin/me/two-factor/replace", mine)).status).toBe(200);
      const enabled = await authPost("/two-factor/enable", { password }, first.cookie);
      expect(enabled.status, await enabled.clone().text()).toBe(200);

      // Abandoned here. The new authenticator never verified, so its codes were never shown
      // and nobody holds them. Everything the account already had has to still work.
      const byCode = await authPost("/sign-in/email", { email, password });
      expect(byCode.status).toBe(200);
      const recovered = await authPost(
        "/two-factor/verify-backup-code",
        { code: first.backupCodes[0] },
        cookieHeader(byCode),
      );
      expect(recovered.status, await recovered.clone().text()).toBe(200);

      const byApp = await authPost("/sign-in/email", { email, password });
      expect(byApp.status).toBe(200);
      const old = await authPost(
        "/two-factor/verify-totp",
        { code: await freshTotpCode(first.secret) },
        cookieHeader(byApp),
      );
      expect(old.status, await old.clone().text()).toBe(200);
    });
```

The e2e case `apps/admin/e2e/my-account.pw.ts:119` also has to go past the challenge screen and
actually sign in, which the review asked for and which only makes sense once the fix is in.

## Done in this round, and green

- jsdom cover for the enrolment screen's copy control, including that the copied value is the
  ungrouped key: `apps/admin/components/setup-key-copy.test.tsx`.
- `credentialsAnnouncement` in `scripts/compose-e2e.mjs`, with assertions in
  `scripts/compose-e2e.test.ts` that it names the file and prints neither the password nor the
  account it opens.
- A pin that the code finishing a replacement cannot also open a sign-in in its own time step.
  The review had this as a live defect; it is not one. The auth proxy already spends an
  in-session factor code before the vendor sees it (`apps/api/src/features/auth/route.ts:137`,
  `sessionCodeSpent`), and that holds on a parked row because the spend passes
  `verifiedOnly: false`. The pin keeps it true.
- A claim-screen comment dropped an issue number.

## Resuming

Remove this file in the resuming commit. Then build the ruled option, restore the pin above,
extend the e2e past the challenge, make the three claims true, and run `pnpm verify`, the forced
run, and the browser gate under the one-heavy-gate rule.
