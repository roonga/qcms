import { describe, expect, it } from "vitest";

import {
  LOAD_PRESSURE_PER_CPU,
  containerCensus,
  describeContainers,
  describeLoad,
  foreignSessions,
  hostPressure,
  parseContainerCensus,
  parseLoadAverage,
  renderHostLine,
  type ContainerCensus,
} from "./host-pressure.js";

/** Waves 11 to 13: eleven Testcontainers across four lanes, and no seat port taken. */
const CROWDED: ContainerCensus = { running: 14, testcontainers: 11, sessions: 4, qcmsStacks: 1 };

/** One lane, mid-suite: its own Postgres and its own reaper, one session. */
const OURS_ALONE: ContainerCensus = { running: 2, testcontainers: 2, sessions: 1, qcmsStacks: 0 };

describe("parseLoadAverage", () => {
  it("reads the three averages the kernel writes", () => {
    expect(parseLoadAverage("6.65 8.19 5.60 1/1847 165281\n", 24)).toEqual({
      oneMinute: 6.65,
      fiveMinute: 8.19,
      fifteenMinute: 5.6,
      cpus: 24,
    });
  });

  it("reports unknown rather than zero when the file is not what it expects", () => {
    expect(parseLoadAverage("", 8)).toBeUndefined();
    expect(parseLoadAverage("not a load average at all", 8)).toBeUndefined();
    expect(parseLoadAverage("1.0 2.0", 8)).toBeUndefined();
  });
});

describe("parseContainerCensus", () => {
  it("counts running containers, Testcontainers among them, and QCMS stacks", () => {
    const census = parseContainerCensus(
      [
        "qcms-local-stack-api-1\t",
        "qcms-dev-s1-postgres-1\t",
        "relaxed_bell\t9f2c1c4e-0000-4000-8000-000000000001",
        "sig-pilot-db-1\t",
      ].join("\n"),
    );
    expect(census).toEqual({ running: 4, testcontainers: 1, sessions: 1, qcmsStacks: 2 });
  });

  it("counts the SESSIONS those containers belong to, not just the containers", () => {
    const census = parseContainerCensus(
      [
        "relaxed_bell\tsession-a",
        "objective_bohr\tsession-a",
        "elated_curie\tsession-b",
        "nervous_hawking\tsession-c",
      ].join("\n"),
    );
    expect(census.testcontainers).toBe(4);
    expect(census.sessions).toBe(3);
  });

  it("treats Docker's empty-label placeholder as no label", () => {
    expect(parseContainerCensus("some_container\t<no value>\n")).toEqual({
      running: 1,
      testcontainers: 0,
      sessions: 0,
      qcmsStacks: 0,
    });
  });

  it("reads an empty daemon as empty rather than as one blank container", () => {
    const empty = { running: 0, testcontainers: 0, sessions: 0, qcmsStacks: 0 };
    expect(parseContainerCensus("")).toEqual(empty);
    expect(parseContainerCensus("\n\n")).toEqual(empty);
  });
});

describe("foreignSessions", () => {
  it("never counts this run's own session as a neighbour", () => {
    expect(foreignSessions(OURS_ALONE)).toBe(0);
    expect(foreignSessions(CROWDED)).toBe(3);
  });

  it("claims no neighbour when the daemon could not be asked", () => {
    expect(foreignSessions(undefined)).toBe(0);
  });
});

describe("hostPressure", () => {
  it("reports another lane's Testcontainers session, which holds no seat port", () => {
    const { reasons } = hostPressure(undefined, CROWDED);

    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toContain("4 Testcontainers sessions on the shared daemon");
    expect(reasons[0]).toContain("3 of them not this run's");
    expect(reasons[0]).toContain("11 containers between them");
  });

  it("reports a run queue at or past the threshold, with the ratio spelled out", () => {
    const { reasons } = hostPressure(
      { oneMinute: 18.42, fiveMinute: 12.1, fifteenMinute: 9.03, cpus: 8 },
      OURS_ALONE,
    );

    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toContain("1m load 18.42 over 8 cpus (2.30 per cpu");
  });

  it("says nothing about a machine that is merely working", () => {
    expect(
      hostPressure({ oneMinute: 8, fiveMinute: 6, fifteenMinute: 4, cpus: 8 }, OURS_ALONE).reasons,
    ).toHaveLength(0);
  });

  it("fires exactly at the threshold rather than just past it", () => {
    const cpus = 8;
    const oneMinute = cpus * LOAD_PRESSURE_PER_CPU;

    expect(
      hostPressure({ oneMinute, fiveMinute: 1, fifteenMinute: 1, cpus }, undefined).reasons,
    ).toHaveLength(1);
  });

  it("claims nothing at all when neither reading could be taken", () => {
    expect(hostPressure(undefined, undefined).reasons).toHaveLength(0);
  });
});

describe("renderHostLine", () => {
  it("puts both readings on one line, for a message that has room for one", () => {
    const line = renderHostLine(
      { oneMinute: 18.42, fiveMinute: 12.1, fifteenMinute: 9.03, cpus: 8 },
      CROWDED,
    );

    expect(line.split("\n")).toHaveLength(1);
    expect(line).toContain("18.42 / 12.10 / 9.03 over 8 cpus");
    expect(line).toContain("14 running, of which 11 Testcontainers across 4 sessions");
  });

  it("names a reading it could not take instead of omitting it", () => {
    expect(describeLoad(undefined)).toContain("no /proc/loadavg");
    expect(describeContainers(undefined)).toContain("docker could not be asked");
  });
});

describe("containerCensus", () => {
  const clock = (...readings: number[]) => {
    const queue = [...readings];
    return () => queue.shift() ?? 0;
  };

  it("tells no Docker apart from a daemon that did not answer", () => {
    const absent = containerCensus({ binary: undefined });
    const overrun = containerCensus({
      binary: "/usr/bin/docker",
      timeoutMs: 5_000,
      now: clock(1_000, 6_012),
      spawn: () => ({
        status: null,
        stdout: "",
        error: Object.assign(new Error("spawnSync docker ETIMEDOUT"), { code: "ETIMEDOUT" }),
      }),
    });

    expect(absent).toEqual({ missing: "no-docker", elapsedMs: 0 });
    expect(overrun).toEqual({ missing: "timed-out", elapsedMs: 5_012 });
    expect(describeContainers(absent)).toBe("unknown (no docker CLI on this host)");
    expect(describeContainers(overrun)).toBe(
      "unknown (the daemon did not answer the census within 5012ms)",
    );
  });

  it("reads an overrun from the clock where the platform reports no ETIMEDOUT", () => {
    const census = containerCensus({
      binary: "/usr/bin/docker",
      timeoutMs: 5_000,
      now: clock(0, 5_000),
      spawn: () => ({ status: null, stdout: "", error: undefined }),
    });
    expect(census).toEqual({ missing: "timed-out", elapsedMs: 5_000 });
  });

  it("reports a quick failure as a failure, not as an overrun", () => {
    const census = containerCensus({
      binary: "/usr/bin/docker",
      now: clock(0, 40),
      spawn: () => ({ status: 1, stdout: "", error: undefined }),
    });
    expect(census).toEqual({ missing: "failed", elapsedMs: 40 });
    expect(describeContainers(census)).toBe("unknown (docker ps failed after 40ms)");
  });

  it("parses an answer and counts no foreign session for a miss", () => {
    const census = containerCensus({
      binary: "/usr/bin/docker",
      spawn: () => ({ status: 0, stdout: "a\ts1\nb\ts2\n", error: undefined }),
    });
    expect(census).toEqual({ running: 2, testcontainers: 2, sessions: 2, qcmsStacks: 0 });
    expect(foreignSessions({ missing: "timed-out", elapsedMs: 5_000 })).toBe(0);
    expect(hostPressure(undefined, { missing: "timed-out", elapsedMs: 5_000 }).reasons).toEqual(
      [],
    );
  });
});
