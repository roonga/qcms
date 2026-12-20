#!/usr/bin/env node
// @ts-check
/**
 * Report, and with `--apply` remove, Testcontainers leftovers a killed run abandoned: containers,
 * networks and volumes carrying Testcontainers' own label. A Compose stack is never a candidate,
 * nor is anything unlabelled or younger than the age guard, which stands in for "its run is gone".
 */

import { execFileSync } from "node:child_process";
import { argv, exit } from "node:process";
import { pathToFileURL } from "node:url";

/** Testcontainers puts this on every object it creates; nothing without it is ever a candidate. */
export const TESTCONTAINERS_LABEL = "org.testcontainers";

export const SESSION_LABEL = "org.testcontainers.session-id";

export const RYUK_LABEL = "org.testcontainers.ryuk";

/** A Compose object is somebody's stack, lane seats and the local stack included. */
export const COMPOSE_LABEL = "com.docker.compose.project";

/**
 * Hours, not minutes: a lane's own suite holds containers while it runs, and a pooled harness
 * client can hold one for a long verify. Only a leftover outlives this.
 */
export const DEFAULT_MIN_AGE_HOURS = 2;

const DOCKER_BINARY_CANDIDATES = ["/usr/bin/docker", "/usr/local/bin/docker", "/bin/docker"];

/**
 * @typedef {"container" | "network" | "volume"} Kind
 * @typedef {"compose" | "unlabelled" | "live" | "undated" | "recent" | "leftover"} Verdict
 * @typedef {{
 *   kind: Kind;
 *   id: string;
 *   name: string;
 *   labels: Record<string, string>;
 *   createdAt: number | undefined;
 *   verdict: Verdict;
 *   detail: string;
 *   removable: boolean;
 * }} Entry
 */

/** Only these states are clearly dead; a missing or unknown state is treated as live. */
const DEAD_STATES = new Set(["exited", "dead", "created"]);

/**
 * @param {string | undefined} state
 * @returns {boolean}
 */
export function isLiveState(state) {
  return !DEAD_STATES.has((state ?? "").trim().toLowerCase());
}

/**
 * `{{.Labels}}` is one comma-separated `k=v` list. A value carrying a comma would split wrongly,
 * which is why only Testcontainers' own labels (ids and booleans) are read from it.
 *
 * @param {string} raw
 * @returns {Record<string, string>}
 */
export function parseLabels(raw) {
  /** @type {Record<string, string>} */
  const labels = {};
  for (const pair of raw.split(",")) {
    const at = pair.indexOf("=");
    if (at <= 0) continue;
    labels[pair.slice(0, at).trim()] = pair.slice(at + 1).trim();
  }
  return labels;
}

/**
 * Docker prints three shapes: `ps` a local time with a zone name, `network ls` nanoseconds and
 * `+0000 UTC`, `volume inspect` RFC 3339. `undefined` for anything else, which keeps the object.
 *
 * @param {string} raw
 * @returns {number | undefined}
 */
export function parseDockerTime(raw) {
  const text = raw.trim();
  const matched =
    /^(?<date>\d{4}-\d{2}-\d{2})[ T](?<time>\d{2}:\d{2}:\d{2})(?<fraction>\.\d+)?\s*(?<zone>Z|[+-]\d{2}:?\d{2})?/u.exec(
      text,
    );
  const groups = matched?.groups;
  if (groups === undefined) return undefined;
  const fraction = (groups.fraction ?? "").slice(0, 4);
  const rawZone = groups.zone ?? "Z";
  const zone =
    rawZone === "Z" || rawZone.includes(":")
      ? rawZone
      : `${rawZone.slice(0, 3)}:${rawZone.slice(3)}`;
  const parsed = Date.parse(`${groups.date}T${groups.time}${fraction}${zone}`);
  return Number.isNaN(parsed) ? undefined : parsed;
}

/**
 * `heldBy` names a live container holding a network or volume; `state` is a container's own.
 *
 * @param {{ kind: Kind; id: string; name: string; labels: Record<string, string>; createdAt: number | undefined; minAgeMs: number; now: number; state?: string | undefined; heldBy?: string | undefined }} input
 * @returns {Entry}
 */
export function classify({ kind, id, name, labels, createdAt, minAgeMs, now, state, heldBy }) {
  /**
   * @param {Verdict} verdict
   * @param {string} detail
   * @param {boolean} removable
   * @returns {Entry}
   */
  const entry = (verdict, detail, removable) => ({
    kind,
    id,
    name,
    labels,
    createdAt,
    verdict,
    detail,
    removable,
  });

  const project = labels[COMPOSE_LABEL];
  if (project !== undefined && project !== "") {
    return entry("compose", `Compose stack ${project}`, false);
  }
  if (labels[TESTCONTAINERS_LABEL] !== "true" && labels[SESSION_LABEL] === undefined) {
    return entry("unlabelled", "no Testcontainers label", false);
  }
  if (kind === "container" && isLiveState(state)) {
    return entry("live", `container state '${state ?? ""}' is not clearly dead`, false);
  }
  if (heldBy !== undefined) return entry("live", `held by live container ${heldBy}`, false);
  if (createdAt === undefined) return entry("undated", "no readable creation time", false);
  const ageMinutes = Math.floor((now - createdAt) / 60_000);
  if (now - createdAt < minAgeMs) {
    return entry("recent", `created ${String(ageMinutes)} min ago, inside the age guard`, false);
  }
  const session = labels[SESSION_LABEL];
  const what = labels[RYUK_LABEL] === "true" ? "Ryuk reaper" : "Testcontainers object";
  return entry(
    "leftover",
    `${what} ${String(ageMinutes)} min old, session ${session ?? "unknown"}`,
    true,
  );
}

/**
 * @param {string} stdout
 * @returns {{ id: string; name: string; createdAt: number | undefined; labels: Record<string, string> }[]}
 */
export function parseListing(stdout) {
  const rows = [];
  for (const line of stdout.split("\n")) {
    if (line.trim() === "") continue;
    const [id = "", name = "", created = "", labels = ""] = line.split("|");
    rows.push({ id, name, createdAt: parseDockerTime(created), labels: parseLabels(labels) });
  }
  return rows;
}

/**
 * `ID|Names|CreatedAt|State|Networks|Mounts|Labels`; the labels come last because they are the
 * only field that carries commas freely.
 *
 * @param {string} stdout
 * @returns {{ id: string; name: string; createdAt: number | undefined; state: string; networks: string[]; mounts: string[]; labels: Record<string, string> }[]}
 */
export function parseContainerListing(stdout) {
  const rows = [];
  for (const line of stdout.split("\n")) {
    if (line.trim() === "") continue;
    const [id = "", name = "", created = "", state = "", networks = "", mounts = "", ...labels] =
      line.split("|");
    rows.push({
      id,
      name,
      createdAt: parseDockerTime(created),
      state: state.trim(),
      networks: networks.split(",").filter((item) => item !== ""),
      mounts: mounts.split(",").filter((item) => item !== ""),
      labels: parseLabels(labels.join("|")),
    });
  }
  return rows;
}

/**
 * Name and labels only: `docker volume ls` reports no creation time.
 *
 * @param {string} stdout
 * @returns {{ id: string; name: string; createdAt: number | undefined; labels: Record<string, string> }[]}
 */
export function parseVolumeListing(stdout) {
  const rows = [];
  for (const line of stdout.split("\n")) {
    if (line.trim() === "") continue;
    const [name = "", labels = ""] = line.split("|");
    rows.push({ id: name, name, createdAt: undefined, labels: parseLabels(labels) });
  }
  return rows;
}

/**
 * `docker volume inspect` carries the creation time the listing lacks.
 *
 * @param {string} stdout
 * @returns {Record<string, number | undefined>}
 */
export function parseVolumeTimes(stdout) {
  /** @type {Record<string, number | undefined>} */
  const times = {};
  for (const line of stdout.split("\n")) {
    if (line.trim() === "") continue;
    const [name = "", created = ""] = line.split("|");
    times[name] = parseDockerTime(created);
  }
  return times;
}

export const LIST_ARGS = Object.freeze({
  containers: [
    "ps",
    "-a",
    "--format",
    "{{.ID}}|{{.Names}}|{{.CreatedAt}}|{{.State}}|{{.Networks}}|{{.Mounts}}|{{.Labels}}",
  ],
  networks: ["network", "ls", "--format", "{{.ID}}|{{.Name}}|{{.CreatedAt}}|{{.Labels}}"],
  volumes: ["volume", "ls", "--format", "{{.Name}}|{{.Labels}}"],
});

/**
 * One census of the daemon, classified. A volume's age takes a second read per volume, asked only
 * about the volumes that are candidates on their labels alone; a volume that vanishes between the
 * listing and that read is skipped.
 *
 * @param {{ docker: (args: readonly string[]) => string; minAgeHours: number; now?: number }} options
 * @returns {Entry[]}
 */
export function scan({ docker, minAgeHours, now = Date.now() }) {
  const minAgeMs = minAgeHours * 60 * 60 * 1000;
  /** @type {Entry[]} */
  const entries = [];

  const containers = parseContainerListing(docker(LIST_ARGS.containers));
  /** @type {Map<string, string>} */
  const heldNetworks = new Map();
  /** @type {Map<string, string>} */
  const heldMounts = new Map();
  for (const row of containers) {
    if (!isLiveState(row.state)) continue;
    for (const network of row.networks) heldNetworks.set(network, row.name || row.id);
    for (const mount of row.mounts) heldMounts.set(mount, row.name || row.id);
  }
  for (const row of containers) {
    entries.push(classify({ kind: "container", ...row, minAgeMs, now }));
  }
  for (const row of parseListing(docker(LIST_ARGS.networks))) {
    entries.push(
      classify({ kind: "network", ...row, minAgeMs, now, heldBy: heldNetworks.get(row.name) }),
    );
  }

  const volumes = parseVolumeListing(docker(LIST_ARGS.volumes));
  const dateable = volumes.filter(
    (row) =>
      (row.labels[COMPOSE_LABEL] ?? "") === "" &&
      (row.labels[TESTCONTAINERS_LABEL] === "true" || row.labels[SESSION_LABEL] !== undefined),
  );
  /** @type {Record<string, number | undefined>} */
  const times = {};
  /** @type {Set<string>} */
  const vanished = new Set();
  for (const row of dateable) {
    try {
      Object.assign(
        times,
        parseVolumeTimes(
          docker(["volume", "inspect", "--format", "{{.Name}}|{{.CreatedAt}}", row.name]),
        ),
      );
    } catch {
      vanished.add(row.name);
    }
  }
  for (const row of volumes) {
    if (vanished.has(row.name)) continue;
    entries.push(
      classify({
        kind: "volume",
        ...row,
        createdAt: times[row.name],
        minAgeMs,
        now,
        heldBy: heldMounts.get(row.name),
      }),
    );
  }

  return entries;
}

export const REMOVE_ARGS = Object.freeze({
  container: ["rm", "--volumes"],
  network: ["network", "rm"],
  volume: ["volume", "rm"],
});

/**
 * @param {string[]} args
 * @returns {{ apply: boolean; strict: boolean; minAgeHours: number }}
 */
export function parseArgs(args) {
  const parsed = { apply: false, strict: false, minAgeHours: DEFAULT_MIN_AGE_HOURS };
  const remaining = [...args];
  while (remaining.length > 0) {
    const arg = /** @type {string} */ (remaining.shift());
    if (arg === "--apply") parsed.apply = true;
    else if (arg === "--strict") parsed.strict = true;
    else if (arg === "--min-age-hours") {
      const value = remaining.shift();
      const hours = Number(value);
      if (value === undefined || !Number.isFinite(hours) || hours < 0) {
        throw new Error(`--min-age-hours needs a non-negative number, got '${String(value)}'`);
      }
      parsed.minAgeHours = hours;
    } else throw new Error(`unknown option: ${arg}`);
  }
  return parsed;
}

function dockerBinary() {
  const found = DOCKER_BINARY_CANDIDATES.find((candidate) => {
    try {
      execFileSync(candidate, ["--version"], { stdio: "ignore", windowsHide: true });
      return true;
    } catch {
      return false;
    }
  });
  if (found === undefined) throw new Error("no docker binary found");
  return found;
}

/**
 * @param {string} binary
 * @returns {(args: readonly string[]) => string}
 */
export function dockerRunner(binary) {
  return (args) =>
    execFileSync(binary, [...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
}

/**
 * @param {string[]} args
 * @param {(args: readonly string[]) => string} [runner]
 * @returns {number}
 */
export function main(args, runner) {
  /** @type {ReturnType<typeof parseArgs>} */
  let options;
  try {
    options = parseArgs(args);
  } catch (error) {
    console.error(
      `prune-testcontainers: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 2;
  }

  /** @type {(args: readonly string[]) => string} */
  let docker;
  try {
    docker = runner ?? dockerRunner(dockerBinary());
  } catch (error) {
    console.error(
      `prune-testcontainers: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 2;
  }

  /** @type {Entry[]} */
  let entries;
  try {
    entries = scan({ docker, minAgeHours: options.minAgeHours });
  } catch (error) {
    console.error(
      `prune-testcontainers: the daemon could not be asked: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 2;
  }

  const removable = entries.filter((entry) => entry.removable);
  const stacks = new Set(
    entries
      .filter((entry) => entry.verdict === "compose")
      .map((entry) => entry.labels[COMPOSE_LABEL] ?? ""),
  );
  console.log(
    `prune-testcontainers: ${String(entries.length)} object(s) on the daemon, ` +
      `${String(removable.length)} Testcontainers leftover(s) older than ${String(options.minAgeHours)}h, ` +
      `${String(stacks.size)} Compose stack(s) left alone${stacks.size === 0 ? "" : ` (${[...stacks].sort().join(", ")})`}.`,
  );

  let failed = 0;
  for (const entry of removable) {
    console.log(
      `  ${options.apply ? "remove " : "leftover"} ${entry.kind} ${entry.name || entry.id}  (${entry.detail})`,
    );
    if (!options.apply) continue;
    try {
      docker([...REMOVE_ARGS[entry.kind], entry.kind === "volume" ? entry.name : entry.id]);
    } catch (error) {
      // Removal never forces, so the daemon refuses an object that is still in use. That
      // refusal is reported and does not stop the sweep.
      failed += 1;
      console.error(
        `  could not remove ${entry.kind} ${entry.name || entry.id}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  if (removable.length === 0) {
    console.log("prune-testcontainers: nothing to remove.");
    return 0;
  }
  if (options.apply) {
    console.log(
      `prune-testcontainers: removed ${String(removable.length - failed)} of ${String(removable.length)}.`,
    );
    return failed === 0 ? 0 : 1;
  }
  console.log("prune-testcontainers: re-run with --apply to remove them.");
  return options.strict ? 1 : 0;
}

if (argv[1] !== undefined && import.meta.url === pathToFileURL(argv[1]).href) {
  exit(main(argv.slice(2)));
}
