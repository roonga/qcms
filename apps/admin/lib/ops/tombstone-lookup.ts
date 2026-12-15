import type { MyAccess } from "../membership/types.ts";
import type { ApiResult } from "../server/api-result.ts";
import type { ErasureScope, Tombstone } from "./types.ts";

/**
 * An eraser's tombstone comes from the erase cell's scope read. The installation-wide log is asked
 * only for a Site administrator, the one caller it does not refuse.
 */
export async function lookUpTombstone(input: {
  readonly sessionId: string;
  readonly scope: ApiResult<ErasureScope> | undefined;
  readonly mine: ApiResult<MyAccess>;
  readonly readLog: () => Promise<ApiResult<readonly Tombstone[]>>;
}): Promise<Tombstone | undefined> {
  if (input.scope?.ok === true && input.scope.data.tombstone !== undefined) {
    return input.scope.data.tombstone;
  }
  if (!input.mine.ok || !input.mine.data.installationAdmin) return undefined;
  const erasures = await input.readLog();
  if (!erasures.ok) return undefined;
  return erasures.data.find((row) => row.sessionId === input.sessionId);
}
