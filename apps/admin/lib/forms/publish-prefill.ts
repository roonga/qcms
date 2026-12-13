import { isEnvironmentName } from "../environment.ts";

export type QueryValue = string | string[] | undefined;

/** A promotion started from a live row: the version, where it is live, and where it goes. */
export interface PublishPrefill {
  readonly version: number;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
}

function single(value: QueryValue): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** A promotion link names a published version and two environments; anything else opens the wizard plain. */
export function prefillFrom(
  query: Readonly<Record<string, QueryValue>>,
  versions: readonly number[],
): PublishPrefill | undefined {
  const version = Number(single(query["version"]));
  if (!versions.includes(version)) return undefined;
  const environment = (name: string | undefined) => (isEnvironmentName(name) ? name : undefined);
  return {
    version,
    from: environment(single(query["from"])),
    to: environment(single(query["to"])),
  };
}
