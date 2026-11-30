import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, describe, expect, it } from "vitest";

import {
  COMMAND,
  COMPOSE_FILE,
  DRY_RUN_FLAG,
  SEAT_ZERO_FLAG,
  composeEnvironment,
  declaredVolumes,
  devProjectName,
  doneLines,
  downArgs,
  dryRunLines,
  parseFlags,
  planReset,
  projectVolumeNames,
  upArgs,
  usageLine,
} from "./dev-admin-reset.mjs";
import { composeProjectName, stablePort } from "./ports.mjs";

const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));

const SCRIPTS = fileURLToPath(new URL(".", import.meta.url));

/** Any run that reached Docker would fail on this rather than touch a real stack. */
const NO_DOCKER = "/nonexistent/qcms-docker-must-not-run";

const roots: string[] = [];

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function scratchCheckout(kind: "primary" | "worktree"): string {
  const root = mkdtempSync(join(tmpdir(), "qcms-dev-admin-reset-"));
  roots.push(root);
  cpSync(SCRIPTS, join(root, "scripts"), { recursive: true });
  cpSync(join(REPO_ROOT, COMPOSE_FILE), join(root, COMPOSE_FILE));
  if (kind === "primary") mkdirSync(join(root, ".git"));
  else writeFileSync(join(root, ".git"), "gitdir: /elsewhere/.git/worktrees/lane\n");
  return root;
}

function plan(environment: Record<string, string>, argv: string[] = [], root = REPO_ROOT) {
  return planReset({ argv, environment, repoRoot: root });
}

const keysOf = (text: string): string[] => declaredVolumes(text).map((volume) => volume.key);

describe("declaredVolumes", () => {
  it("reads the one volume docker-compose.dev.yml declares", () => {
    expect(declaredVolumes(readFileSync(join(REPO_ROOT, COMPOSE_FILE), "utf8"))).toEqual([
      { key: "qcms-pgdata", external: false },
    ]);
  });

  it("ignores a service's own volumes list", () => {
    const text = [
      "services:",
      "  postgres:",
      "    volumes:",
      "      - qcms-pgdata:/var/lib/postgresql/data",
      "      - ./seed:/seed",
      "",
      "volumes:",
      "  qcms-pgdata:",
      "",
    ].join("\n");
    expect(keysOf(text)).toEqual(["qcms-pgdata"]);
  });

  it("reads every top-level volume without reading a volume's driver options", () => {
    const text = [
      "volumes:",
      "  qcms-pgdata:",
      "  qcms-artifacts:",
      "    driver: local",
      "    driver_opts:",
      "      type: tmpfs",
      "",
    ].join("\n");
    expect(keysOf(text)).toEqual(["qcms-pgdata", "qcms-artifacts"]);
  });

  it("keeps reading past a comment at any indentation, including column 0", () => {
    const text = [
      "volumes:",
      "# the block's own comment, flush left",
      "  qcms-pgdata: # trailing",
      "  # indented comment",
      "  qcms-second:",
      "",
    ].join("\n");
    expect(keysOf(text)).toEqual(["qcms-pgdata", "qcms-second"]);
  });

  it("reads a quoted key", () => {
    expect(keysOf(["volumes:", '  "qcms-pgdata":', "  'qcms-second':", ""].join("\n"))).toEqual([
      "qcms-pgdata",
      "qcms-second",
    ]);
  });

  it("reads a four-space block as readily as a two-space one", () => {
    expect(
      keysOf(["volumes:", "    qcms-pgdata:", "        driver: local", ""].join("\n")),
    ).toEqual(["qcms-pgdata"]);
  });

  it("takes a name override, which Compose uses verbatim", () => {
    expect(
      declaredVolumes(["volumes:", "  qcms-pgdata:", '    name: "shared-pgdata"', ""].join("\n")),
    ).toEqual([{ key: "qcms-pgdata", name: "shared-pgdata", external: false }]);
  });

  it("marks an external volume, whatever spelling says so", () => {
    expect(
      declaredVolumes(
        ["volumes:", "  one:", "    external: true", "  two:", '    external: "yes"', ""].join(
          "\n",
        ),
      ),
    ).toEqual([
      { key: "one", external: true },
      { key: "two", external: true },
    ]);
  });

  it("stops at the next top-level key", () => {
    expect(keysOf(["volumes:", "  one:", "networks:", "  two:", ""].join("\n"))).toEqual(["one"]);
  });

  it("finds nothing in a file that declares no volumes", () => {
    expect(declaredVolumes("services:\n  postgres:\n    image: postgres:16-alpine\n")).toEqual([]);
  });
});

describe("projectVolumeNames", () => {
  it("prefixes a declared key with the project", () => {
    expect(projectVolumeNames("qcms-dev-s7", [{ key: "qcms-pgdata", external: false }])).toEqual({
      removed: ["qcms-dev-s7_qcms-pgdata"],
      external: [],
    });
  });

  it("uses a name override as given, since Compose does not prefix one", () => {
    expect(
      projectVolumeNames("qcms-dev-s7", [
        { key: "qcms-pgdata", name: "shared-pgdata", external: false },
      ]),
    ).toEqual({ removed: ["shared-pgdata"], external: [] });
  });

  it("reports an external volume apart from what goes, because down leaves it", () => {
    expect(
      projectVolumeNames("qcms-dev-s7", [
        { key: "qcms-pgdata", external: false },
        { key: "kept", external: true },
      ]),
    ).toEqual({ removed: ["qcms-dev-s7_qcms-pgdata"], external: ["qcms-dev-s7_kept"] });
  });
});

describe("devProjectName", () => {
  it("names the dev:admin project for every seat, as scripts/ports.mjs does", () => {
    for (let seat = 0; seat <= 9; seat += 1)
      expect(devProjectName(seat)).toBe(composeProjectName(seat));
    expect(devProjectName(0)).toBe("qcms-dev");
    expect(devProjectName(7)).toBe("qcms-dev-s7");
  });

  it("never names the solo Compose stack or the e2e stack", () => {
    for (let seat = 0; seat <= 9; seat += 1)
      expect(devProjectName(seat)).not.toContain("qcms-local-stack");
  });

  it("refuses a seat outside the allocation rather than composing a project name for it", () => {
    expect(() => devProjectName(10)).toThrow(/out of range/);
    expect(() => devProjectName(-1)).toThrow(/out of range/);
  });

  it("refuses when ports.mjs names a project this command does not recognise", () => {
    expect(() => devProjectName(7, "qcms-local-stack-s7")).toThrow(
      /not the one\s+this command is allowed to remove/,
    );
    expect(() => devProjectName(7, "qcms-dev")).toThrow(/qcms-dev-s7/);
    expect(() => devProjectName(0, "qcms-dev-s0")).toThrow(/qcms-dev/);
  });

  it("returns the shape it expects, not the name it was handed", () => {
    expect(devProjectName(7, "qcms-dev-s7")).toBe("qcms-dev-s7");
    expect(devProjectName(0, "qcms-dev")).toBe("qcms-dev");
  });

  it("names both sides in the refusal, so the disagreement is readable", () => {
    let message = "";
    try {
      devProjectName(7, "qcms-local-stack-s7");
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain("qcms-local-stack-s7");
    expect(message).toContain("qcms-dev-s7");
  });
});

describe("parseFlags", () => {
  it("takes the two flags, in either order, and defaults both off", () => {
    expect(parseFlags([])).toEqual({ dryRun: false, confirmSeatZero: false });
    expect(parseFlags([DRY_RUN_FLAG])).toEqual({ dryRun: true, confirmSeatZero: false });
    expect(parseFlags([SEAT_ZERO_FLAG, DRY_RUN_FLAG])).toEqual({
      dryRun: true,
      confirmSeatZero: true,
    });
  });

  it("refuses anything else, so a typo in the confirmation is not a silent yes", () => {
    expect(() => parseFlags(["--confirm-seat0"])).toThrow(/unknown argument/);
    expect(() => parseFlags(["--force"])).toThrow(/unknown argument/);
    expect(() => parseFlags([DRY_RUN_FLAG, "7"])).toThrow(/unknown argument/);
  });

  it("names the usage line it refuses against", () => {
    expect(usageLine()).toContain(COMMAND);
    expect(usageLine()).toContain(DRY_RUN_FLAG);
  });
});

describe("planReset seat guards", () => {
  it("requires an explicit seat in a worktree", () => {
    expect(() => plan({}, [], scratchCheckout("worktree"))).toThrow(/linked git worktree/);
  });

  it("requires an explicit seat in the primary checkout too", () => {
    expect(() => plan({}, [], scratchCheckout("primary"))).toThrow(
      /QCMS_PORT_SEAT is not set, so `pnpm dev:admin:fresh`/,
    );
  });

  it("treats an empty or blank seat as unset rather than as seat 0", () => {
    const root = scratchCheckout("primary");
    expect(() => plan({ QCMS_PORT_SEAT: "" }, [], root)).toThrow(/is not set/);
    expect(() => plan({ QCMS_PORT_SEAT: "  " }, [], root)).toThrow(/is not set/);
  });

  it("refuses a seat that is not a single digit", () => {
    expect(() => plan({ QCMS_PORT_SEAT: "10" })).toThrow(/not a valid port seat/);
    expect(() => plan({ QCMS_PORT_SEAT: "x" })).toThrow(/not a valid port seat/);
  });

  it("refuses seat 0 on the explicit seat alone", () => {
    expect(() => plan({ QCMS_PORT_SEAT: "0" })).toThrow(/needs a second yes/);
    expect(() => plan({ QCMS_PORT_SEAT: "0" }, [DRY_RUN_FLAG])).toThrow(new RegExp(SEAT_ZERO_FLAG));
  });

  it("accepts seat 0 only with the second confirmation", () => {
    expect(plan({ QCMS_PORT_SEAT: "0" }, [SEAT_ZERO_FLAG]).project).toBe("qcms-dev");
  });

  it("needs no confirmation flag on any other seat", () => {
    expect(plan({ QCMS_PORT_SEAT: "7" }).project).toBe("qcms-dev-s7");
  });

  it("refuses the seat-0 confirmation on a seat that is not 0, so it stays a habit nobody forms", () => {
    expect(() => plan({ QCMS_PORT_SEAT: "7" }, [SEAT_ZERO_FLAG])).toThrow(
      /Only seat 0 takes a second confirmation/,
    );
  });
});

describe("planReset project guard", () => {
  it("refuses a COMPOSE_PROJECT_NAME that is not this seat's dev:admin project", () => {
    expect(() =>
      plan({ QCMS_PORT_SEAT: "7", COMPOSE_PROJECT_NAME: "qcms-local-stack-s7" }),
    ).toThrow(/not this seat's dev:admin project/);
    expect(() => plan({ QCMS_PORT_SEAT: "7", COMPOSE_PROJECT_NAME: "qcms-dev" })).toThrow(
      /not this seat's dev:admin project/,
    );
  });

  it("allows the variable when it names exactly this seat's project", () => {
    expect(plan({ QCMS_PORT_SEAT: "7", COMPOSE_PROJECT_NAME: "qcms-dev-s7" }).project).toBe(
      "qcms-dev-s7",
    );
  });
});

describe("the plan a reset runs", () => {
  it("scopes the volume names to this seat's project and takes the port from ports.mjs", () => {
    const planned = plan({ QCMS_PORT_SEAT: "7" });
    expect(planned).toEqual({
      seat: 7,
      project: "qcms-dev-s7",
      volumes: ["qcms-dev-s7_qcms-pgdata"],
      externalVolumes: [],
      dbPort: String(stablePort("postgres", 7)),
      dryRun: false,
    });
  });

  it("refuses when the compose file declares nothing this reset would remove", () => {
    const root = scratchCheckout("primary");
    writeFileSync(join(root, COMPOSE_FILE), "services:\n  postgres:\n    image: postgres\n");
    expect(() => plan({ QCMS_PORT_SEAT: "7" }, [], root)).toThrow(/would reset nothing/);
  });

  it("refuses when the only declared volume is external, since down leaves one alone", () => {
    const root = scratchCheckout("primary");
    writeFileSync(join(root, COMPOSE_FILE), "volumes:\n  qcms-pgdata:\n    external: true\n");
    expect(() => plan({ QCMS_PORT_SEAT: "7" }, [], root)).toThrow(/would reset nothing/);
  });

  it("names the project on both halves and removes volumes on the down half only", () => {
    const planned = plan({ QCMS_PORT_SEAT: "7" });
    expect(downArgs(planned)).toEqual([
      "compose",
      "--project-name",
      "qcms-dev-s7",
      "--file",
      COMPOSE_FILE,
      "down",
      "--volumes",
      "--remove-orphans",
    ]);
    expect(upArgs(planned)).toEqual([
      "compose",
      "--project-name",
      "qcms-dev-s7",
      "--file",
      COMPOSE_FILE,
      "up",
      "--detach",
      "--wait",
    ]);
    expect(upArgs(planned)).not.toContain("--volumes");
  });

  it("brings the stack back on the seat's own database port", () => {
    const environment = composeEnvironment(plan({ QCMS_PORT_SEAT: "7" }), {});
    expect(environment.QCMS_DB_PORT).toBe(String(stablePort("postgres", 7)));
    expect(environment.QCMS_DB_NAME).toBe("qcms");
  });

  it("keeps a supplied database name and password rather than overriding them", () => {
    const environment = composeEnvironment(plan({ QCMS_PORT_SEAT: "7" }), {
      QCMS_DB_NAME: "other",
      QCMS_DB_PASSWORD: "supplied",
    });
    expect(environment.QCMS_DB_NAME).toBe("other");
    expect(environment.QCMS_DB_PASSWORD).toBe("supplied");
  });

  it("defers to a supplied QCMS_DB_PORT, as scripts/dev-stack.mjs does", () => {
    // Another seat's allocated postgres port, so the value cannot be the one seat 7 computes.
    const supplied = String(stablePort("postgres", 8));
    const planned = plan({ QCMS_PORT_SEAT: "7", QCMS_DB_PORT: supplied });
    expect(planned.dbPort).toBe(supplied);
    expect(composeEnvironment(planned, { QCMS_DB_PORT: supplied }).QCMS_DB_PORT).toBe(supplied);
    expect(planned.project).toBe("qcms-dev-s7");
  });
});

describe("what a dry run prints", () => {
  const lines = dryRunLines(plan({ QCMS_PORT_SEAT: "7" }, [DRY_RUN_FLAG]), {}).join("\n");

  it("names the project, the volume and the port, and says nothing was removed", () => {
    expect(lines).toContain("nothing was removed");
    expect(lines).toContain("qcms-dev-s7");
    expect(lines).toContain("qcms-dev-s7_qcms-pgdata");
    expect(lines).toContain(String(stablePort("postgres", 7)));
  });

  it("prints both commands it would run", () => {
    expect(lines).toContain(
      "compose --project-name qcms-dev-s7 --file docker-compose.dev.yml down",
    );
    expect(lines).toContain("up --detach --wait");
  });

  it("names no other seat's project", () => {
    expect(lines).not.toContain("qcms-dev-s8");
    expect(lines).not.toMatch(/qcms-local-stack\S/);
  });

  it("says Compose decides what goes rather than claiming the list is the whole answer", () => {
    expect(lines).toContain("Compose decides what goes with --volumes");
    expect(lines).toContain("declares for this project");
  });

  it("names the daemon it would reach when the environment points somewhere", () => {
    const planned = plan({ QCMS_PORT_SEAT: "7" }, [DRY_RUN_FLAG]);
    const printed = dryRunLines(planned, {
      DOCKER_HOST: "ssh://elsewhere",
      DOCKER_CONTEXT: "remote",
    }).join("\n");
    expect(printed).toContain("DOCKER_HOST");
    expect(printed).toContain("ssh://elsewhere");
    expect(printed).toContain("remote");
    expect(lines).not.toContain("DOCKER_HOST");
  });

  it("reports a volume Compose would leave alone apart from what goes", () => {
    const printed = dryRunLines(
      {
        seat: 7,
        project: "qcms-dev-s7",
        volumes: ["qcms-dev-s7_qcms-pgdata"],
        externalVolumes: ["kept"],
        dbPort: "7720",
        dryRun: true,
      },
      {},
    ).join("\n");
    expect(printed).toContain("left alone");
    expect(printed).toContain("kept (declared external)");
  });

  it("points at the command that migrates and seeds the empty database", () => {
    expect(doneLines(plan({ QCMS_PORT_SEAT: "7" })).join("\n")).toContain(
      "QCMS_PORT_SEAT=7 pnpm dev:admin",
    );
  });
});

describe("the command line", () => {
  function run(args: string[], seat?: string, root = REPO_ROOT) {
    const environment: Record<string, string | undefined> = {
      ...process.env,
      QCMS_DOCKER_BIN: NO_DOCKER,
    };
    if (seat === undefined) delete environment.QCMS_PORT_SEAT;
    else environment.QCMS_PORT_SEAT = seat;
    const result = spawnSync(
      process.execPath,
      [join(root, "scripts", "dev-admin-reset.mjs"), ...args],
      {
        cwd: root,
        env: environment,
        encoding: "utf8",
      },
    );
    return { status: result.status, stdout: result.stdout, stderr: result.stderr };
  }

  it("prints a plan and exits clean on a dry run", () => {
    const { status, stdout } = run([DRY_RUN_FLAG], "7");
    expect(status).toBe(0);
    expect(stdout).toContain("nothing was removed");
    expect(stdout).toContain("qcms-dev-s7_qcms-pgdata");
  });

  it("refuses with no seat, before anything is spawned, and without a stack trace", () => {
    const { status, stdout, stderr } = run([], undefined, scratchCheckout("primary"));
    expect(status).toBe(1);
    expect(stderr).toContain("QCMS_PORT_SEAT");
    expect(stdout).not.toContain("removing project");
    expect(stderr).not.toMatch(/\n\s+at /);
  });

  it("refuses seat 0 without the confirmation, dry run included", () => {
    const refused = run([DRY_RUN_FLAG], "0");
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain(SEAT_ZERO_FLAG);
    expect(refused.stdout).toBe("");
  });

  it("plans seat 0 once both the seat and the flag are given", () => {
    const { status, stdout } = run([DRY_RUN_FLAG, SEAT_ZERO_FLAG], "0");
    expect(status).toBe(0);
    expect(stdout).toContain("qcms-dev_qcms-pgdata");
  });

  it("refuses an unknown argument rather than ignoring it", () => {
    const { status, stderr } = run(["--force"], "7");
    expect(status).toBe(1);
    expect(stderr).toContain("unknown argument");
  });
});

describe("the package script", () => {
  it("is the one documented entry point", () => {
    const manifest = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(manifest.scripts["dev:admin:fresh"]).toBe("node scripts/dev-admin-reset.mjs");
    expect(COMMAND).toBe("pnpm dev:admin:fresh");
  });
});
