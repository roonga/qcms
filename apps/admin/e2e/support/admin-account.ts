import {
  createTestAdmin as createAdminAccount,
  issueTestClaimLink,
  openDbHandle,
} from "../../../api/e2e/support/admin-accounts.js";
import { readFixtures } from "../../../portal/e2e/support/fixtures.js";

import { ADMIN_BASE_URL, FIXED_AUTH_SECRET } from "./harness-config.js";

// A run-local password prevents a credential leaked by one run from authorizing the next.
export const TEST_PASSWORD = `e2e-admin-${Buffer.from(crypto.getRandomValues(new Uint8Array(18))).toString("base64url")}`;

// Separate accounts keep spec files from sharing mutable two-factor state.
export function uniqueAdminEmail(label: string): string {
  return `e2e.${label}.${Date.now().toString(36)}@admin.test`;
}

// Create the account without a confirmed factor so enrollment still exercises the browser flow.
export async function createTestAdmin(
  email: string,
  options: {
    readonly name?: string;
    readonly mustChangePassword?: boolean;
    // Defaults to full team grants; the installation claim alone authorizes no authoring or response reads.
    readonly grants?: readonly string[];
    readonly owner?: boolean;
    // Defaults to claimed; an unclaimed account reaches its own claim and nothing else.
    readonly claimed?: boolean;
    // Defaults to false.
    readonly siteAdministrator?: boolean;
  } = {},
): Promise<void> {
  await createAdminAccount({
    databaseUrl: readFixtures().databaseUrl,
    authSecret: FIXED_AUTH_SECRET,
    adminBaseUrl: ADMIN_BASE_URL,
    email,
    password: TEST_PASSWORD,
    ...(options.name !== undefined && { name: options.name }),
    ...(options.grants !== undefined && { grants: options.grants }),
    ...(options.owner !== undefined && { owner: options.owner }),
    ...(options.claimed !== undefined && { claimed: options.claimed }),
    ...(options.siteAdministrator !== undefined && {
      siteAdministrator: options.siteAdministrator,
    }),
    mustChangePassword: options.mustChangePassword === true,
  });
}

// Enroll before marking provisional: the bootstrap gate prevents a provisional account from enrolling.
export async function markProvisional(email: string): Promise<void> {
  const handle = openDbHandle(readFixtures().databaseUrl);
  try {
    const updated = await handle.query(
      `update "user" set "mustChangePassword" = true where email = $1`,
      [email],
    );
    // The harness row type omits the driver's rowCount; verify a matched account so the fixture cannot pass vacuously.
    if (updated.rows.length === 0 && (updated as { rowCount?: number }).rowCount === 0) {
      throw new Error(`markProvisional matched no account for ${email}`);
    }
  } finally {
    await handle.close();
  }
}

/** The id the account routes take, for a spec that has to reach a real account's page. */
export async function accountIdOf(email: string): Promise<string> {
  const handle = openDbHandle(readFixtures().databaseUrl);
  try {
    const { rows } = await handle.query<{ id: string }>(`select id from "user" where email = $1`, [
      email,
    ]);
    const [row] = rows;
    if (row === undefined) throw new Error(`accountIdOf matched no account for ${email}`);
    return row.id;
  } finally {
    await handle.close();
  }
}

/** Forget the newest TOTP time step the account spent, so its next code need not wait for the clock. */
export async function rewindTotpStep(email: string): Promise<void> {
  const handle = openDbHandle(readFixtures().databaseUrl);
  try {
    await handle.query(
      `update "twoFactor" set "lastTotpStep" = null
         where "userId" = (select id from "user" where email = $1)`,
      [email],
    );
  } finally {
    await handle.close();
  }
}

/** The token an emailed sign-in link would carry, for a spec that drives the claim screen. */
export async function signInLinkFor(
  email: string,
  options: {
    readonly expiresAt?: Date;
    readonly purpose?: "account-created" | "reactivated" | "reset";
  } = {},
): Promise<string> {
  return (await claimLinkFor(email, options)).token;
}

/** The link's own path, hint and all, as the message would carry it. */
export async function claimLinkFor(
  email: string,
  options: {
    readonly expiresAt?: Date;
    readonly purpose?: "account-created" | "reactivated" | "reset";
  } = {},
): Promise<{ readonly token: string; readonly claimPath: string }> {
  return issueTestClaimLink({
    databaseUrl: readFixtures().databaseUrl,
    authSecret: FIXED_AUTH_SECRET,
    adminBaseUrl: ADMIN_BASE_URL,
    email,
    ...(options.expiresAt === undefined ? {} : { expiresAt: options.expiresAt }),
    ...(options.purpose === undefined ? {} : { purpose: options.purpose }),
  });
}
