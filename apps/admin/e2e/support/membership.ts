import { createHash, randomUUID } from "node:crypto";

import { openDbHandle } from "../../../api/e2e/support/admin-accounts.js";
import { readFixtures } from "../../../portal/e2e/support/fixtures.js";

/**
 * Suspend one hold as `purpose` performed by `performerEmail` would, so a spec reaches the
 * re-confirm state without driving the Site configuration screens. The act a suspension
 * answers to is read from the newest sign-in link, so the stand-in issues that link too.
 */
export async function suspendHold(
  workspaceId: string,
  groupName: string,
  email: string,
  performerEmail: string,
  purpose: "reset" | "reactivated" = "reset",
): Promise<void> {
  const handle = openDbHandle(readFixtures().databaseUrl);
  try {
    const updated = await handle.query<{ userId: string; suspendedBy: string }>(
      `update "teamMember" set "suspendedAt" = now(),
              "suspendedBy" = (select id from "user" where email = $4)
        where "teamId" = (select id from "team" where name = $2 and "organizationId" = $1)
          and "userId" = (select id from "user" where email = $3)
        returning "userId", "suspendedBy"`,
      [workspaceId, groupName, email, performerEmail],
    );
    const hold = updated.rows[0];
    if (updated.rows.length !== 1 || hold === undefined) {
      throw new Error(`suspendHold matched no hold for ${email} in ${groupName}`);
    }
    await handle.query(
      `insert into control.sign_in_links
         ("user_id", "token_hash", "purpose", "expires_at", "issued_by")
       values ($1, $2, $3, now() + interval '1 hour', $4)`,
      [
        hold.userId,
        createHash("sha256").update(randomUUID()).digest("hex"),
        purpose,
        hold.suspendedBy,
      ],
    );
  } finally {
    await handle.close();
  }
}
