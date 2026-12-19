import { drizzle } from "drizzle-orm/node-postgres";
import type pg from "pg";

import type { Executor } from "../queries/executor.js";

/**
 * The command's executor: `drizzle(pool)` with no schema matches `Executor` structurally but not
 * nominally. It serves the query builder over imported tables, which is all the command uses, and
 * not the relational `exec.query` API, which needs the schema.
 */
export function schemaLessExecutor(pool: pg.Pool): Executor {
  return drizzle(pool) as unknown as Executor;
}
