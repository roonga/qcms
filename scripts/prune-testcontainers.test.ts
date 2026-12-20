/**
 * The selection logic only: no daemon is asked. The listing fixtures are real `docker` output
 * from a host carrying two lane stacks, so the Compose cases are the ones that actually occur.
 */
import { describe, expect, it } from "vitest";

import {
  COMPOSE_LABEL,
  DEFAULT_MIN_AGE_HOURS,
  LIST_ARGS,
  classify,
  main,
  parseArgs,
  parseDockerTime,
  parseLabels,
  parseListing,
  parseVolumeTimes,
  scan,
  SESSION_LABEL,
  TESTCONTAINERS_LABEL,
  RYUK_LABEL,
} from "./prune-testcontainers.mjs";

const NOW = Date.parse("2026-12-20T12:00:00Z");

const HOUR = 60 * 60 * 1000;

const MIN_AGE_MS = DEFAULT_MIN_AGE_HOURS * HOUR;

function at(hoursAgo: number): number {
  return NOW - hoursAgo * HOUR;
}

function testcontainers(extra: Record<string, string> = {}): Record<string, string> {
  return { [TESTCONTAINERS_LABEL]: "true", [SESSION_LABEL]: "ses_abc", ...extra };
}

function verdictOf(
  labels: Record<string, string>,
  createdAt: number | undefined,
): { readonly verdict: string; readonly removable: boolean; readonly detail: string } {
  const entry = classify({
    kind: "container",
    id: "c1",
    name: "nostalgic-bohr",
    labels,
    createdAt,
    minAgeMs: MIN_AGE_MS,
    now: NOW,
  });
  return { verdict: entry.verdict, removable: entry.removable, detail: entry.detail };
}

describe("reading what the daemon printed", () => {
  it("splits a real label list", () => {
    const labels = parseLabels(
      "com.docker.compose.config-hash=c6d7d7,com.docker.compose.project=qcms-dev-s3," +
        "com.docker.compose.service=postgres,desktop.docker.io/ports/5432/tcp=:7320",
    );
    expect(labels[COMPOSE_LABEL]).toBe("qcms-dev-s3");
    expect(labels["desktop.docker.io/ports/5432/tcp"]).toBe(":7320");
  });

  it("reads the three creation-time shapes docker prints", () => {
    // `docker ps`, a local zone with a name.
    expect(parseDockerTime("2026-12-20 11:40:48 +1100 AEDT")).toBe(
      Date.parse("2026-12-20T11:40:48+11:00"),
    );
    // `docker network ls`, nanoseconds and `+0000 UTC`.
    expect(parseDockerTime("2026-12-20 00:40:48.367974677 +0000 UTC")).toBe(
      Date.parse("2026-12-20T00:40:48.367Z"),
    );
    // `docker volume inspect`, RFC 3339.
    expect(parseDockerTime("2026-12-20T00:40:48Z")).toBe(Date.parse("2026-12-20T00:40:48Z"));
  });

  it("gives no time rather than a wrong one", () => {
    expect(parseDockerTime("")).toBeUndefined();
    expect(parseDockerTime("about an hour ago")).toBeUndefined();
  });
});

describe("what may be removed", () => {
  it("keeps every Compose object, whatever else it carries", () => {
    for (const project of ["qcms-dev-s7", "qcms-local-stack", "qcms-dev-s0"]) {
      const kept = verdictOf(testcontainers({ [COMPOSE_LABEL]: project }), at(72));
      expect(kept.removable, project).toBe(false);
      expect(kept.verdict, project).toBe("compose");
      expect(kept.detail, project).toContain(project);
    }
  });

  it("keeps anything Testcontainers did not label", () => {
    expect(verdictOf({}, at(72))).toMatchObject({ verdict: "unlabelled", removable: false });
    expect(verdictOf({ "org.opencontainers.image.title": "postgres" }, at(72))).toMatchObject({
      verdict: "unlabelled",
      removable: false,
    });
  });

  it("keeps a leftover younger than the age guard", () => {
    expect(verdictOf(testcontainers(), at(1))).toMatchObject({
      verdict: "recent",
      removable: false,
    });
    expect(verdictOf(testcontainers(), at(DEFAULT_MIN_AGE_HOURS - 0.01))).toMatchObject({
      removable: false,
    });
  });

  it("keeps an object whose creation time did not parse", () => {
    expect(verdictOf(testcontainers(), undefined)).toMatchObject({
      verdict: "undated",
      removable: false,
    });
  });

  it("removes a labelled leftover past the guard, and names its session", () => {
    const stale = verdictOf(testcontainers(), at(5));
    expect(stale).toMatchObject({ verdict: "leftover", removable: true });
    expect(stale.detail).toContain("ses_abc");
  });

  it("removes the reaper the same run left behind, and says so", () => {
    const ryuk = verdictOf(testcontainers({ [RYUK_LABEL]: "true" }), at(5));
    expect(ryuk.removable).toBe(true);
    expect(ryuk.detail).toContain("Ryuk");
  });

  it("takes the session label alone as Testcontainers' own", () => {
    expect(verdictOf({ [SESSION_LABEL]: "ses_abc" }, at(5))).toMatchObject({ removable: true });
  });
});

const CONTAINERS = [
  "133805ccf301|qcms-dev-s3-postgres-1|2026-12-20 11:40:48 +1100 AEDT|com.docker.compose.project=qcms-dev-s3,com.docker.compose.service=postgres",
  "aaaa11112222|nostalgic-bohr|2026-12-20 01:00:00 +0000 UTC|org.testcontainers=true,org.testcontainers.session-id=ses_gone",
  "bbbb11112222|testcontainers-ryuk-ses_gone|2026-12-20 01:00:00 +0000 UTC|org.testcontainers=true,org.testcontainers.ryuk=true,org.testcontainers.session-id=ses_gone",
  "cccc11112222|busy-pare|2026-12-20 11:59:00 +0000 UTC|org.testcontainers=true,org.testcontainers.session-id=ses_live",
  "dddd11112222|somebody-elses-tool|2026-12-01 01:00:00 +0000 UTC|",
].join("\n");

const NETWORKS = [
  "aa2fcd4c719a|qcms-dev-s3_default|2026-12-20 00:40:48.367974677 +0000 UTC|com.docker.compose.project=qcms-dev-s3",
  "bf0ab4cf8e0b|bridge|2026-12-14 18:55:49.317849332 +0000 UTC|",
  "ee0ab4cf8e0b|ses_gone|2026-12-20 01:00:00.000000000 +0000 UTC|org.testcontainers=true,org.testcontainers.session-id=ses_gone",
].join("\n");

const VOLUMES = [
  "qcms-dev-s3_qcms-pgdata|com.docker.compose.project=qcms-dev-s3,com.docker.compose.volume=qcms-pgdata",
  "0f1e2d|org.testcontainers=true,org.testcontainers.session-id=ses_gone",
  "unlabelled-volume|",
].join("\n");

/** A daemon that answers the fixtures above and records every call. */
function stubDocker(): {
  readonly docker: (args: readonly string[]) => string;
  readonly calls: readonly (readonly string[])[];
} {
  const calls: (readonly string[])[] = [];
  const docker = (args: readonly string[]): string => {
    calls.push(args);
    if (args[0] === "ps") return CONTAINERS;
    if (args[0] === "network" && args[1] === "ls") return NETWORKS;
    if (args[0] === "volume" && args[1] === "ls") return VOLUMES;
    if (args[0] === "volume" && args[1] === "inspect") return "0f1e2d|2026-12-20T01:00:00Z";
    return "";
  };
  return { docker, calls };
}

describe("one census of the daemon", () => {
  it("picks the abandoned session's objects and nothing else", () => {
    const { docker, calls } = stubDocker();
    const entries = scan({ docker, minAgeHours: DEFAULT_MIN_AGE_HOURS, now: NOW });
    expect(entries.filter((entry) => entry.removable).map((entry) => entry.name)).toEqual([
      "nostalgic-bohr",
      "testcontainers-ryuk-ses_gone",
      "ses_gone",
      "0f1e2d",
    ]);
    // The live session's container, both lane stacks and the unlabelled objects stay.
    expect(entries.filter((entry) => !entry.removable).map((entry) => entry.name)).toEqual([
      "qcms-dev-s3-postgres-1",
      "busy-pare",
      "somebody-elses-tool",
      "qcms-dev-s3_default",
      "bridge",
      "qcms-dev-s3_qcms-pgdata",
      "unlabelled-volume",
    ]);
    // A volume's age needs a second read, asked only about the volumes labels admit.
    const inspect = calls.find((args) => args[0] === "volume" && args[1] === "inspect");
    expect(inspect?.slice(-1)).toEqual(["0f1e2d"]);
  });

  it("asks the daemon for nothing it cannot read back", () => {
    const { docker, calls } = stubDocker();
    scan({ docker, minAgeHours: DEFAULT_MIN_AGE_HOURS, now: NOW });
    expect(calls).toContainEqual(LIST_ARGS.containers);
    expect(calls).toContainEqual(LIST_ARGS.networks);
    expect(calls).toContainEqual(LIST_ARGS.volumes);
  });

  it("holds a volume whose age the second read did not answer", () => {
    const calls: (readonly string[])[] = [];
    const docker = (args: readonly string[]): string => {
      calls.push(args);
      if (args[0] === "volume" && args[1] === "ls") return VOLUMES;
      if (args[0] === "volume" && args[1] === "inspect") return "";
      return "";
    };
    const entries = scan({ docker, minAgeHours: DEFAULT_MIN_AGE_HOURS, now: NOW });
    expect(entries.find((entry) => entry.name === "0f1e2d")).toMatchObject({
      verdict: "undated",
      removable: false,
    });
  });
});

describe("the command itself", () => {
  it("removes nothing without --apply", () => {
    const { docker, calls } = stubDocker();
    expect(main([], docker)).toBe(0);
    expect(calls.filter((args) => args.includes("rm"))).toEqual([]);
  });

  it("names each object the way its own remove verb takes it", () => {
    const { docker, calls } = stubDocker();
    expect(main(["--apply"], docker)).toBe(0);
    const removals = calls.filter((args) => args.includes("rm"));
    expect(removals).toEqual([
      ["rm", "--force", "--volumes", "aaaa11112222"],
      ["rm", "--force", "--volumes", "bbbb11112222"],
      ["network", "rm", "ee0ab4cf8e0b"],
      ["volume", "rm", "0f1e2d"],
    ]);
  });

  it("reports a refusal and keeps going", () => {
    const { docker } = stubDocker();
    const refusing = (args: readonly string[]): string => {
      if (args[0] === "network" && args[1] === "rm")
        throw new Error("network has active endpoints");
      return docker(args);
    };
    expect(main(["--apply"], refusing)).toBe(1);
  });

  it("exits 1 on a finding under --strict, so a check can use it", () => {
    const { docker } = stubDocker();
    expect(main(["--strict"], docker)).toBe(1);
  });

  it("refuses an option it does not know and an age that is not a number", () => {
    expect(() => parseArgs(["--force"])).toThrow(/unknown option/u);
    expect(() => parseArgs(["--min-age-hours", "soon"])).toThrow(/non-negative/u);
    expect(parseArgs(["--min-age-hours", "0", "--apply"])).toEqual({
      apply: true,
      strict: false,
      minAgeHours: 0,
    });
  });

  it("parses a listing line with no labels at all", () => {
    expect(parseListing("abc|name|2026-12-20T00:00:00Z|")).toEqual([
      {
        id: "abc",
        name: "name",
        createdAt: Date.parse("2026-12-20T00:00:00Z"),
        labels: {},
      },
    ]);
    expect(parseVolumeTimes("")).toEqual({});
  });
});
