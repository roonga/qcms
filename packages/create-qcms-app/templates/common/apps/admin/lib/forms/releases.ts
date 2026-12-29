import { t } from "../i18n/index.ts";

// Render rollback from the API field, never infer it independently in client screens.

export interface ReleaseRecord {
  readonly formId: string;
  readonly environment: string;
  readonly version: number;
  readonly sequence: number;
  readonly fromEnvironment: string | null;
  readonly releasedBy: string;
  /** `null` for an actor no account holds, such as a seed or a removed account. */
  readonly releasedByEmail: string | null;
  readonly releasedAt: string;
  readonly approvedBy: string | null;
  readonly approvedByEmail: string | null;
  readonly replacedVersion: number | null;
  readonly rollback: boolean;

  readonly closed: boolean;
}

/** The accounts a release history names, by id, for a screen that holds only the id elsewhere. */
export function accountNamesOf(
  releases: readonly ReleaseRecord[],
): Readonly<Record<string, string>> {
  const names: Record<string, string> = {};
  for (const row of releases) {
    if (row.releasedByEmail !== null) names[row.releasedBy] = row.releasedByEmail;
    if (row.approvedBy !== null && row.approvedByEmail !== null) {
      names[row.approvedBy] = row.approvedByEmail;
    }
  }
  return names;
}

export function parseReleases(value: unknown): readonly ReleaseRecord[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const row = entry as Partial<Record<keyof ReleaseRecord, unknown>>;
    if (
      typeof row.formId !== "string" ||
      typeof row.environment !== "string" ||
      typeof row.version !== "number" ||
      typeof row.sequence !== "number" ||
      typeof row.releasedBy !== "string" ||
      typeof row.releasedAt !== "string" ||
      typeof row.rollback !== "boolean"
    ) {
      return [];
    }
    return [
      {
        formId: row.formId,
        environment: row.environment,
        version: row.version,
        sequence: row.sequence,
        fromEnvironment: typeof row.fromEnvironment === "string" ? row.fromEnvironment : null,
        releasedBy: row.releasedBy,
        releasedByEmail: typeof row.releasedByEmail === "string" ? row.releasedByEmail : null,
        releasedAt: row.releasedAt,
        approvedBy: typeof row.approvedBy === "string" ? row.approvedBy : null,
        approvedByEmail: typeof row.approvedByEmail === "string" ? row.approvedByEmail : null,
        replacedVersion: typeof row.replacedVersion === "number" ? row.replacedVersion : null,
        rollback: row.rollback,
        closed: row.closed === true,
      },
    ];
  });
}

// Derive current release from the same history shown in the table so a second read cannot disagree.
export function currentReleaseByEnvironment(
  releases: readonly ReleaseRecord[],
): ReadonlyMap<string, ReleaseRecord> {
  const current = new Map<string, ReleaseRecord>();
  for (const release of releases) {
    if (!current.has(release.environment)) current.set(release.environment, release);
  }
  return current;
}

/** An account as a person reads it: never the internal id, which names no one they know. */
export function accountLabel(
  id: string,
  email: string | null,
  known: Readonly<Record<string, string>> = {},
): string {
  return email ?? known[id] ?? t("forms.account.notFound");
}

export function releaserName(row: ReleaseRecord): string {
  return accountLabel(row.releasedBy, row.releasedByEmail);
}

export function approverName(row: ReleaseRecord): string | null {
  return row.approvedBy === null ? null : accountLabel(row.approvedBy, row.approvedByEmail);
}

/** Environments other than `target` serving `version` now: the sources a promotion may record. */
export function servingSources(
  releases: readonly ReleaseRecord[],
  version: number,
  target: string,
): readonly string[] {
  return [...currentReleaseByEnvironment(releases).values()]
    .filter((row) => row.environment !== target && row.version === version)
    .map((row) => row.environment);
}

/** Whether `environment` served `version` before; the API's own rollback reading (ADR-40). */
export function servedBefore(
  releases: readonly ReleaseRecord[],
  environment: string,
  version: number,
): boolean {
  return releases.some((row) => row.environment === environment && row.version === version);
}

export function environmentsByVersion(
  releases: readonly ReleaseRecord[],
): Readonly<Record<string, readonly string[]>> {
  const byVersion = new Map<string, string[]>();
  for (const release of releases) {
    const key = String(release.version);
    const seen = byVersion.get(key) ?? [];
    if (!seen.includes(release.environment)) seen.push(release.environment);
    byVersion.set(key, seen);
  }
  return Object.fromEntries(byVersion);
}

export function currentEnvironmentsByVersion(
  releases: readonly ReleaseRecord[],
): Readonly<Record<string, readonly string[]>> {
  const byVersion = new Map<string, string[]>();
  for (const release of currentReleaseByEnvironment(releases).values()) {
    const key = String(release.version);
    const seen = byVersion.get(key) ?? [];
    seen.push(release.environment);
    byVersion.set(key, seen);
  }
  return Object.fromEntries([...byVersion].map(([key, names]) => [key, [...names].sort()]));
}

export function releasedVersions(releases: readonly ReleaseRecord[]): ReadonlySet<number> {
  return new Set(releases.map((release) => release.version));
}
