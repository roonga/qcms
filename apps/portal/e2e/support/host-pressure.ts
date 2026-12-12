import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { availableParallelism } from "node:os";

export interface HostLoad {
  readonly oneMinute: number;
  readonly fiveMinute: number;
  readonly fifteenMinute: number;
  /** Logical CPUs, so a load figure can be read as a ratio rather than a magnitude. */
  readonly cpus: number;
}

export interface ContainerCensus {
  /** Every running container the daemon reports, this run's own included. */
  readonly running: number;
  /** Of those, how many carry a Testcontainers session label. */
  readonly testcontainers: number;
  readonly sessions: number;

  readonly qcmsStacks: number;
}

/** A census that was not taken. No Docker and a daemon too busy to answer are opposite facts. */
export interface CensusMiss {
  readonly missing: "no-docker" | "timed-out" | "failed";
  readonly elapsedMs: number;
}

export type CensusReading = ContainerCensus | CensusMiss | undefined;

function answered(reading: CensusReading): reading is ContainerCensus {
  return reading !== undefined && !("missing" in reading);
}

export function parseLoadAverage(text: string, cpus: number): HostLoad | undefined {
  const fields = text.trim().split(/\s+/).slice(0, 3).map(Number);
  if (fields.length < 3 || fields.some((value) => !Number.isFinite(value))) return undefined;
  const [oneMinute, fiveMinute, fifteenMinute] = fields as [number, number, number];
  return { oneMinute, fiveMinute, fifteenMinute, cpus };
}

/** The host's load right now, or `undefined` where `/proc/loadavg` is not readable. */
export function hostLoad(): HostLoad | undefined {
  try {
    return parseLoadAverage(readFileSync("/proc/loadavg", "utf8"), availableParallelism());
  } catch {
    return undefined;
  }
}

const DOCKER_CENSUS_TIMEOUT_MS = 5_000;

const DOCKER_BINARY_CANDIDATES = [
  "/usr/bin/docker",
  "/usr/local/bin/docker",
  "/bin/docker",
  "/opt/homebrew/bin/docker",
];

/** The first candidate that exists, or `undefined` when Docker is not installed here. */
function dockerBinary(): string | undefined {
  return DOCKER_BINARY_CANDIDATES.find((candidate) => existsSync(candidate));
}

/**
 * Turn `docker ps` output into a census.
 *
 * One line per running container, tab-separated as `name<TAB>session-id`, where the
 * session id is Testcontainers' own label and is empty for everything else. Parsed
 * separately from the spawn so the shape can be tested without a daemon.
 */
export function parseContainerCensus(stdout: string): ContainerCensus {
  const lines = stdout.split("\n").filter((line) => line.trim() !== "");
  const sessions = new Set<string>();
  let testcontainers = 0;
  let qcmsStacks = 0;
  for (const line of lines) {
    const [name = "", sessionId = ""] = line.split("\t");
    const session = sessionId.trim();
    if (session !== "" && session !== "<no value>") {
      testcontainers += 1;
      sessions.add(session);
    }
    if (name.startsWith("qcms-")) qcmsStacks += 1;
  }
  return { running: lines.length, testcontainers, sessions: sessions.size, qcmsStacks };
}

const DOCKER_CENSUS_ARGS: readonly string[] = [
  "ps",
  "--format",
  '{{.Names}}\t{{.Label "org.testcontainers.session-id"}}',
];

type CensusSpawn = (
  binary: string,
  args: readonly string[],
  timeoutMs: number,
) => {
  readonly status: number | null;
  readonly stdout: string | undefined;
  readonly error?: Error | undefined;
};

const spawnCensus: CensusSpawn = (binary, args, timeoutMs) =>
  spawnSync(binary, [...args], {
    encoding: "utf8",
    timeout: timeoutMs,
    stdio: ["ignore", "pipe", "ignore"],
  });

/** Injectable so each kind of miss can be tested without a daemon. */
export interface CensusProbe {
  /** `null` when Docker is not installed here. */
  readonly binary?: string | null;
  readonly spawn?: CensusSpawn;
  readonly timeoutMs?: number;
  readonly now?: () => number;
}

export function containerCensus({
  binary = dockerBinary() ?? null,
  spawn = spawnCensus,
  timeoutMs = DOCKER_CENSUS_TIMEOUT_MS,
  now = Date.now,
}: CensusProbe = {}): ContainerCensus | CensusMiss {
  if (binary === null) return { missing: "no-docker", elapsedMs: 0 };
  const started = now();
  let probed: ReturnType<CensusSpawn> | undefined;
  try {
    probed = spawn(binary, DOCKER_CENSUS_ARGS, timeoutMs);
  } catch {
    probed = undefined;
  }
  const elapsedMs = now() - started;
  if (probed?.status === 0 && typeof probed.stdout === "string") {
    return parseContainerCensus(probed.stdout);
  }
  // The elapsed comparison covers a platform that does not report `ETIMEDOUT`.
  const code = (probed?.error as NodeJS.ErrnoException | undefined)?.code;
  const timedOut = code === "ETIMEDOUT" || elapsedMs >= timeoutMs;
  return { missing: timedOut ? "timed-out" : "failed", elapsedMs };
}

export function describeLoad(load: HostLoad | undefined): string {
  if (load === undefined) return "unknown (no /proc/loadavg)";
  const ratio = (load.oneMinute / load.cpus).toFixed(2);
  return (
    `${load.oneMinute.toFixed(2)} / ${load.fiveMinute.toFixed(2)} / ` +
    `${load.fifteenMinute.toFixed(2)} over ${String(load.cpus)} cpus (1m load is ${ratio} per cpu)`
  );
}

export function describeContainers(census: CensusReading): string {
  if (census === undefined) return "unknown (docker could not be asked)";
  if ("missing" in census) {
    if (census.missing === "no-docker") return "unknown (no docker CLI on this host)";
    const elapsed = String(census.elapsedMs);
    if (census.missing === "timed-out") {
      return `unknown (the daemon did not answer the census within ${elapsed}ms)`;
    }
    return `unknown (docker ps failed after ${elapsed}ms)`;
  }
  return (
    `${String(census.running)} running, of which ${String(census.testcontainers)} ` +
    `Testcontainers across ${String(census.sessions)} session${census.sessions === 1 ? "" : "s"} ` +
    `and ${String(census.qcmsStacks)} QCMS Compose`
  );
}

/**
 * How many Testcontainers sessions on the daemon are not this run's.
 *
 * At most one session belongs to this run, whether or not it has booted a container yet,
 * so subtracting one is the conservative reading: it can under-report a neighbour (when
 * this run has started nothing), never invent one.
 */
export function foreignSessions(census: CensusReading): number {
  if (!answered(census)) return 0;
  return Math.max(0, census.sessions - 1);
}

export const LOAD_PRESSURE_PER_CPU = 2;

/** Everything about the machine that could explain a red that this branch cannot. */
export interface HostPressure {
  /** One phrase per reason, ready to print. Empty when the machine looked quiet. */
  readonly reasons: readonly string[];
}

/**
 * What, if anything, about this machine argues that a red might not be the branch's own.
 *
 * Deliberately narrow. Only two things qualify: another lane's Testcontainers session on
 * the shared daemon, and a run queue well past the CPU count. Both are facts about the
 * host that the seat scheme does not partition and that no diff can cause.
 */
export function hostPressure(
  load: HostLoad | undefined,
  census: CensusReading,
): HostPressure {
  const reasons: string[] = [];
  const foreign = foreignSessions(census);
  if (foreign > 0 && answered(census)) {
    reasons.push(
      `${String(census.sessions)} Testcontainers sessions on the shared daemon ` +
        `(${String(foreign)} of them not this run's), ${String(census.testcontainers)} containers between them`,
    );
  }
  if (load !== undefined && load.oneMinute >= load.cpus * LOAD_PRESSURE_PER_CPU) {
    reasons.push(
      `1m load ${load.oneMinute.toFixed(2)} over ${String(load.cpus)} cpus ` +
        `(${(load.oneMinute / load.cpus).toFixed(2)} per cpu, at or past ${String(LOAD_PRESSURE_PER_CPU)})`,
    );
  }
  return { reasons };
}

/**
 * The machine on one line, for a message that has room for one line.
 *
 * The seat refusal uses this: it already prints who holds the port, and the question it
 * cannot otherwise answer is whether picking another seat will help or whether the
 * machine is simply full.
 */
export function renderHostLine(
  load: HostLoad | undefined = hostLoad(),
  census: CensusReading = containerCensus(),
): string {
  return `host: load ${describeLoad(load)}; containers ${describeContainers(census)}`;
}

/** The memoised line, so a process spawns at most one `docker ps` however often it asks. */
let sampledLine: string | undefined;

export function hostLineOnce(): string {
  sampledLine ??= renderHostLine();
  return sampledLine;
}
