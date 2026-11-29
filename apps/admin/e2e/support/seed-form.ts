import { openDbHandle } from "../../../api/e2e/support/index.js";
import { readFixtures } from "../../../portal/e2e/support/fixtures.js";

/** The seeded insurance fixture every agent spec addresses. */
export const SEED_FORM_ID = "frm_auto_quote";

/**
 * Reopen the shared seed to new responses, before and after any spec that closes it and however
 * that spec ended: intake left shut refuses the same close on a retry and on every later spec.
 * Every environment at once, because a spec closes the one its own screen was in.
 */
export async function reopenSeedForm(): Promise<void> {
  const handle = openDbHandle(readFixtures().databaseUrl);
  try {
    await handle.query(
      `insert into control."form_releases"
         (form_id, environment, version, sequence, from_environment, released_by, approved_by, closed)
       select newest.form_id, newest.environment, newest.version, newest.sequence + 1, null,
              newest.released_by, null, false
         from (select release.*,
                      row_number() over (partition by release.environment
                                         order by release.sequence desc) as rank
                 from control."form_releases" as release
                where release.form_id = $1) as newest
        where newest.rank = 1 and newest.closed`,
      [SEED_FORM_ID],
    );
  } finally {
    await handle.close();
  }
}
