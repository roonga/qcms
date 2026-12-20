#!/usr/bin/env node
// DATABASE_URL=... qcms-db-starter-groups
//
// Node built-ins are allowed here: this is a process boundary, not handler scope (R4).
import process from "node:process";

import pg from "pg";

import { describeError } from "./environment/describe-error.js";
import { schemaLessExecutor } from "./environment/executor.js";
import { ownsControlSchema } from "./environment/command.js";
import { backfillStarterGroups } from "./starter-groups/backfill.js";

const USAGE = `Usage:
  qcms-db-starter-groups

  Gives every active workspace the four starter groups of docs/WORKSPACE_ACCESS.md
  section 4: Authors, Publishers, Response viewers and Response erasers. Authors
  covers every environment but prod, or carries Edit forms alone on a site whose
  only environment is prod.

  It takes no argument. DATABASE_URL must name the migration credential (the role
  that owns \`control\`).

  It adds nobody: a backfilled group is empty until an administrator grants somebody
  a place in it (SEC-3). It skips a group whose name, or whose role and environment
  set, is already in the workspace, so it is idempotent and a repeated run creates
  nothing twice. Each group it creates writes one \`group\` audit row with actor
  \`system\`. An archived workspace is left alone.`;

type Exec = Parameters<typeof ownsControlSchema>[0];

async function run(exec: Exec): Promise<number> {
  const connected = await ownsControlSchema(exec);
  if (!connected.owns) {
    // Never the connection string: it carries the password.
    process.stderr.write(
      `qcms-db starter-groups failed: ${connected.role} does not own the control schema. ` +
        "This command runs beside the migration and must use the migration credential, " +
        "never an application one (SEC-10).\n",
    );
    return 1;
  }

  let completed = 0;
  let report;
  try {
    report = await backfillStarterGroups(exec, () => {
      completed += 1;
    });
  } catch (error) {
    process.stderr.write(
      `qcms-db starter-groups failed: ${describeError(error)}\n` +
        `${String(completed)} workspace(s) were completed before the failure, each in its own ` +
        "transaction. A re-run is safe: it skips every group already there.\n",
    );
    return 1;
  }
  process.stdout.write(`environments: ${report.environments.join(", ")}\n`);
  for (const workspace of report.workspaces) {
    const created = workspace.created.length === 0 ? "nothing" : workspace.created.join(", ");
    process.stdout.write(`${workspace.slug}: created ${created}\n`);
    for (const skip of workspace.skipped) {
      const because =
        skip.because === "name"
          ? "a group of that name is already there"
          : `${skip.existingName} already carries those roles and environments`;
      process.stdout.write(`  skipped ${skip.name}: ${because}\n`);
    }
  }
  const workspaces = `${String(report.workspaces.length)} active workspace(s)`;
  process.stdout.write(
    report.created === 0
      ? `\ncreated nothing: each place is already held across ${workspaces}.\n`
      : `\ncreated ${String(report.created)} access group(s) across ${workspaces}, with ` +
          "nobody in them. Add people on the workspace's Members screen; until then these " +
          "groups grant nothing. No restart is needed: every grant is read per request.\n",
  );
  return 0;
}

async function main(): Promise<number> {
  if (process.argv.slice(2).length > 0) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl === undefined || databaseUrl.trim() === "") {
    process.stderr.write("qcms-db starter-groups failed: DATABASE_URL is required\n");
    return 1;
  }

  const pool = new pg.Pool({ connectionString: databaseUrl });
  try {
    return await run(schemaLessExecutor(pool));
  } catch (error) {
    process.stderr.write(`qcms-db starter-groups failed: ${describeError(error)}\n`);
    return 1;
  } finally {
    await pool.end();
  }
}

process.exitCode = await main();
