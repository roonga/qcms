import { spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, describe, expect, it } from "vitest";

import {
  COMPOSE_FILES,
  SUBCOMMANDS,
  SUPPLIED_VARIABLES,
  TEARDOWN_SUBCOMMANDS,
  bannerOptionsFor,
  bootstrapCredentials,
  devStackBannerLines,
  devStackEnvironmentOverrides,
  missingVariables,
  parseEnvFile,
  pinAdminAuthSecret,
  pinNoticeLines,
  preflightMessage,
  requiredVariables,
  requiredVariablesIn,
  seatPorts,
  seedNoticeLine,
  teardownPlaceholders,
  usageLine,
} from "./dev-compose.mjs";
import {
  assertTeardownSeatChosen,
  composeProjectName,
  localStackProjectName,
  stablePort,
} from "./ports.mjs";

const scratch = mkdtempSync(join(tmpdir(), "qcms-dev-compose-"));

const mode = (path: string): number => statSync(path).mode & 0o777;
afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

describe("localStackProjectName", () => {
  it("names seat 0's stack something a person recognises in docker compose ls", () => {
    expect(localStackProjectName(0)).toBe("qcms-local-stack");
  });

  it("gives every other seat its own project, so down --volumes cannot cross lanes", () => {
    const names = new Set([0, 1, 2, 9].map((seat) => localStackProjectName(seat)));
    expect(names.size).toBe(4);
    expect(localStackProjectName(3)).toBe("qcms-local-stack-s3");
  });

  it("collides with neither the dev database nor the full-stack e2e stack, at any seat", () => {
    for (const seat of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      const local = localStackProjectName(seat);
      expect(local).not.toBe(composeProjectName(seat));
      expect(local).not.toBe(`${composeProjectName(seat)}-full-stack-e2e`);
    }
  });
});

describe("seatPorts", () => {
  it("derives all four from the allocation rather than writing any of them down", () => {
    expect(seatPorts(3)).toEqual({
      portal: stablePort("portal", 3),
      admin: stablePort("admin", 3),
      observability: stablePort("observability", 3),
      dbViewer: stablePort("dbViewer", 3),
    });
  });

  it("moves every port together when the seat moves", () => {
    const zero = Object.values(seatPorts(0));
    const seven = Object.values(seatPorts(7));
    expect(zero.some((port) => seven.includes(port))).toBe(false);
  });
});

describe("devStackEnvironmentOverrides", () => {
  const ports = seatPorts(2);
  const overrides = devStackEnvironmentOverrides({ ports, adminAuthSecret: "pinned-secret" });

  it("keeps each base URL on the port that service is actually published on", () => {
    expect(overrides.QCMS_ADMIN_BASE_URL).toBe(`http://127.0.0.1:${String(ports.admin)}`);
    expect(overrides.QCMS_PORTAL_BASE_URL).toBe(`http://127.0.0.1:${String(ports.portal)}`);
    expect(overrides.QCMS_ADMIN_PORT).toBe(String(ports.admin));
    expect(overrides.QCMS_PORTAL_PORT).toBe(String(ports.portal));
  });

  it("publishes the two toolbox services on this seat's slots", () => {
    expect(overrides.QCMS_OBSERVABILITY_PORT).toBe(String(ports.observability));
    expect(overrides.QCMS_DB_VIEWER_PORT).toBe(String(ports.dbViewer));
  });

  it("pins the bind address to loopback whatever .env says", () => {
    expect(overrides.QCMS_BIND_ADDRESS).toBe("127.0.0.1");
  });

  it("carries the pinned auth secret, so the API cannot generate a fresh one", () => {
    expect(overrides.QCMS_ADMIN_AUTH_SECRET).toBe("pinned-secret");
  });
});

describe("requiredVariables", () => {
  it("finds the variables Compose refuses to default", () => {
    expect(requiredVariablesIn("A: ${FOO:?set FOO}\nB: ${BAR:-default}\nC: ${FOO:?again}")).toEqual(
      ["FOO"],
    );
  });

  it("ignores a plain interpolation and a defaulted one", () => {
    expect(requiredVariablesIn("${QCMS_BIND_ADDRESS:-127.0.0.1} ${PLAIN}")).toEqual([]);
  });

  // If the scan stopped finding them the preflight would go quiet and Compose's own
  // error would come back.
  it("names the database password and the viewer password from the real files", () => {
    const required = requiredVariables();
    expect(required).toContain("QCMS_DB_PASSWORD");
    expect(required).toContain("QCMS_DB_VIEWER_PASSWORD");
  });

  it("never demands a value this command supplies itself", () => {
    const required = requiredVariables();
    for (const supplied of SUPPLIED_VARIABLES) expect(required).not.toContain(supplied);
    const raw = COMPOSE_FILES.flatMap((file) =>
      requiredVariablesIn(readFileSync(join(import.meta.dirname, "..", file), "utf8")),
    );
    expect(raw).toContain("QCMS_ADMIN_AUTH_SECRET");
    expect(raw).toContain("QCMS_ADMIN_BASE_URL");
  });
});

describe("parseEnvFile and missingVariables", () => {
  it("reads pairs and skips comments and blanks", () => {
    expect(parseEnvFile("# note\n\nA=1\nB = two \n")).toEqual({ A: "1", B: "two" });
  });

  it("strips one layer of surrounding quotes", () => {
    expect(parseEnvFile(`A="quoted"\nB='single'`)).toEqual({ A: "quoted", B: "single" });
  });

  it("keeps an = inside a value, which secrets contain", () => {
    expect(parseEnvFile("A=abc=def==").A).toBe("abc=def==");
  });

  it("counts an empty value as missing, not as supplied", () => {
    expect(missingVariables(["A"], { A: "" }, {})).toEqual(["A"]);
    expect(missingVariables(["A"], { A: "   " }, {})).toEqual(["A"]);
  });

  it("lets the shell environment satisfy a variable the file lacks", () => {
    expect(missingVariables(["A"], {}, { A: "from-shell" })).toEqual([]);
  });

  it("lets the file satisfy one the shell lacks", () => {
    expect(missingVariables(["A"], { A: "from-file" }, {})).toEqual([]);
  });
});

describe("preflightMessage", () => {
  it("names every missing variable", () => {
    const message = preflightMessage(["QCMS_DB_PASSWORD", "QCMS_DB_VIEWER_PASSWORD"], true);
    expect(message).toContain("QCMS_DB_PASSWORD");
    expect(message).toContain("QCMS_DB_VIEWER_PASSWORD");
  });

  it("says where the viewer password is documented, since the template does not carry it", () => {
    const message = preflightMessage(["QCMS_DB_VIEWER_PASSWORD"], true);
    expect(message).toContain("docs/DEVELOPER_GUIDE.md");
    expect(message).toContain("NOT in that template");
  });

  it("offers the copy step only when there is no .env at all", () => {
    expect(preflightMessage(["QCMS_DB_PASSWORD"], false)).toContain("cp .env.compose.example");
    expect(preflightMessage(["QCMS_DB_PASSWORD"], true)).not.toContain("cp .env.compose.example");
  });

  it("suggests generating a value and never supplies one", () => {
    const message = preflightMessage(["QCMS_DB_VIEWER_PASSWORD"], true);
    expect(message).toContain("openssl rand");
    expect(message).toContain("Nothing in this repo picks one for you");
  });
});

describe("pinAdminAuthSecret", () => {
  it("prefers a secret the developer exported", () => {
    const path = join(scratch, "ambient");
    expect(pinAdminAuthSecret({ environment: { QCMS_ADMIN_AUTH_SECRET: "mine" }, path })).toEqual({
      secret: "mine",
      source: "environment",
    });
  });

  it("generates one on first use and writes it where the next run will find it", () => {
    const path = join(scratch, "generated");
    const first = pinAdminAuthSecret({ environment: {}, path });
    expect(first.source).toBe("generated");
    expect(first.secret.length).toBeGreaterThan(30);

    const second = pinAdminAuthSecret({ environment: {}, path });
    expect(second).toEqual({ secret: first.secret, source: "file" });
  });

  it("returns the same value across runs, which is what keeps an enrolment alive", () => {
    const path = join(scratch, "stable");
    const runs = new Set(
      Array.from({ length: 5 }, () => pinAdminAuthSecret({ environment: {}, path }).secret),
    );
    expect(runs.size).toBe(1);
  });

  it("writes the file readable only by its owner", () => {
    const path = join(scratch, "mode");
    pinAdminAuthSecret({ environment: {}, path });
    expect(mode(path)).toBe(0o600);
  });

  /**
   * `writeFileSync`'s `mode` applies only when the call creates the file and is
   * silently ignored on an existing one, so every case here starts from a file that
   * already exists at a wider mode.
   */
  describe("an existing pin file at a wider mode", () => {
    it("is tightened to owner-only when it is read", () => {
      const path = join(scratch, "loose-read");
      writeFileSync(path, "QCMS_ADMIN_AUTH_SECRET=already-pinned\n");
      chmodSync(path, 0o644);

      const result = pinAdminAuthSecret({ environment: {}, path });

      expect(result.source).toBe("file");
      expect(result.secret).toBe("already-pinned");
      expect(mode(path)).toBe(0o600);
    });

    it("reports what it tightened, so the change is not silent", () => {
      const path = join(scratch, "loose-report");
      writeFileSync(path, "QCMS_ADMIN_AUTH_SECRET=already-pinned\n");
      chmodSync(path, 0o644);
      expect(pinAdminAuthSecret({ environment: {}, path }).tightenedFrom).toBe("644");
    });

    it("is tightened on the REGENERATE path too, where `mode` is ignored outright", () => {
      const path = join(scratch, "loose-write");
      writeFileSync(path, "QCMS_ADMIN_AUTH_SECRET=\n");
      chmodSync(path, 0o646);

      expect(pinAdminAuthSecret({ environment: {}, path }).source).toBe("generated");
      expect(mode(path)).toBe(0o600);
    });

    it("says nothing when the file was already owner-only", () => {
      const path = join(scratch, "already-tight");
      writeFileSync(path, "QCMS_ADMIN_AUTH_SECRET=already-pinned\n");
      chmodSync(path, 0o600);
      expect(pinAdminAuthSecret({ environment: {}, path }).tightenedFrom).toBeUndefined();
    });

    it("does not loosen a deliberately read-only file", () => {
      const path = join(scratch, "read-only");
      writeFileSync(path, "QCMS_ADMIN_AUTH_SECRET=already-pinned\n");
      chmodSync(path, 0o400);
      expect(pinAdminAuthSecret({ environment: {}, path }).tightenedFrom).toBeUndefined();
      expect(mode(path)).toBe(0o400);
    });
  });

  it("rethrows a failure that is not a missing file rather than regenerating", () => {
    const path = join(scratch, "a-directory");
    mkdirSync(path, { recursive: true });
    expect(() => pinAdminAuthSecret({ environment: {}, path })).toThrow();
  });

  it("regenerates rather than returning an empty stored value", () => {
    const path = join(scratch, "empty");
    writeFileSync(path, "QCMS_ADMIN_AUTH_SECRET=\n");
    expect(pinAdminAuthSecret({ environment: {}, path }).source).toBe("generated");
  });
});

describe("devStackBannerLines", () => {
  const ports = seatPorts(0);
  const banner = (
    credentials: { email: string; password: string } | undefined,
    inContainer = false,
  ): string =>
    devStackBannerLines({
      ports,
      project: localStackProjectName(0),
      credentials,
      inContainer,
    }).join("\n");

  const created = banner({ email: "dev@qcms.test", password: "dev-secret-value" });

  it("prints all four URLs a person can open", () => {
    for (const port of Object.values(ports))
      expect(created).toContain(`http://127.0.0.1:${String(port)}`);
  });

  it("names the Compose project, which is what dev:down addresses", () => {
    expect(created).toContain("qcms-local-stack");
  });

  it("prints no credential when an existing account was promoted, and says its password applies", () => {
    const promoted = devStackBannerLines({
      ports,
      project: localStackProjectName(0),
      credentials: { email: "dev@qcms.test", password: "dev-secret-value" },
      inContainer: false,
      promoted: true,
    }).join("\n");
    expect(promoted).not.toContain("dev-secret-value");
    expect(promoted).toContain("existing password");
  });

  it("says how to serve test when the portal serves Production only", () => {
    expect(created).toContain("QCMS_PORTAL_ENVIRONMENTS=test");
    const servingTest = devStackBannerLines({
      ports,
      project: localStackProjectName(0),
      credentials: undefined,
      inContainer: false,
      portalEnvironments: "test",
    }).join("\n");
    expect(servingTest).not.toContain("QCMS_PORTAL_ENVIRONMENTS");
    const prodListed = devStackBannerLines({
      ports,
      project: localStackProjectName(0),
      credentials: undefined,
      inContainer: false,
      portalEnvironments: " prod ",
    }).join("\n");
    expect(prodListed).toContain("QCMS_PORTAL_ENVIRONMENTS=test");
    const invalidOnly = devStackBannerLines({
      ports,
      project: localStackProjectName(0),
      credentials: undefined,
      inContainer: false,
      portalEnvironments: "9bad,te-st",
    }).join("\n");
    expect(invalidOnly).toContain("QCMS_PORTAL_ENVIRONMENTS=test");
  });

  it("prints the credential this run created", () => {
    expect(created).toContain("dev@qcms.test");
    expect(created).toContain("dev-secret-value");
  });

  it("warns that first sign-in forces TOTP enrolment with codes shown once", () => {
    expect(created).toContain("authenticator app");
    expect(created).toMatch(/TOTP enrolment/i);
    expect(created).toMatch(/recovery codes are shown exactly once/i);
  });

  it("says where safe application logs and their traces are available", () => {
    expect(created).toContain("admin / admin");
    expect(created).toContain("Observability home dashboard");
    expect(created).toContain("Explore -> Loki");
    expect(created).toContain("qcms-admin");
    expect(created).toContain("no answers, PII or secrets");
  });

  it("explains the skip when an administrator already existed", () => {
    const skipped = banner(undefined);
    expect(skipped).toContain("already had an administrator");
    expect(skipped).toContain("QCMS_PORT_SEAT=0 pnpm dev:down");
    expect(skipped).not.toContain("password  ");
  });

  it("tells a dev-container reader that the ports are on the host's loopback", () => {
    expect(banner(undefined, true)).toContain("HOST's");
    expect(banner(undefined, false)).not.toContain("HOST's");
  });

  it("always says how to stop it, naming the seat so the command works in the primary checkout", () => {
    expect(created).toContain("QCMS_PORT_SEAT=0 pnpm dev:down");
    const seated = devStackBannerLines({
      ports: seatPorts(3),
      project: "p",
      credentials: undefined,
      inContainer: false,
      seat: 3,
    }).join("\n");
    expect(seated).toContain("QCMS_PORT_SEAT=3 pnpm dev:down");
    expect(seated).not.toContain("QCMS_PORT_SEAT=0");
  });
});

describe("bootstrapCredentials", () => {
  const fromFile = {
    QCMS_ADMIN_EMAIL: "file@qcms.test",
    QCMS_ADMIN_TEMP_PASSWORD: "from-the-file",
  };

  it("takes both from the env file when the shell sets neither", () => {
    expect(bootstrapCredentials(fromFile, {})).toEqual({
      email: "file@qcms.test",
      password: "from-the-file",
    });
  });

  it("lets the shell win over the env file", () => {
    const shell = {
      QCMS_ADMIN_EMAIL: "shell@qcms.test",
      QCMS_ADMIN_TEMP_PASSWORD: "from-the-shell",
    };
    expect(bootstrapCredentials(fromFile, shell)).toEqual({
      email: "shell@qcms.test",
      password: "from-the-shell",
    });
  });

  it("generates a fresh password when nothing sets one", () => {
    const first = bootstrapCredentials({}, {});
    expect(first.email).toBe("dev@qcms.test");
    expect(first.password).toMatch(/^dev-.{20,}$/);
    expect(bootstrapCredentials({}, {}).password).not.toBe(first.password);
  });

  it("counts an empty value as unset at every rung", () => {
    const blank = { QCMS_ADMIN_EMAIL: "  ", QCMS_ADMIN_TEMP_PASSWORD: "" };
    expect(bootstrapCredentials(fromFile, blank)).toEqual({
      email: "file@qcms.test",
      password: "from-the-file",
    });
    const neither = bootstrapCredentials(blank, { QCMS_ADMIN_PASSWORD: "" });
    expect(neither.email).toBe("dev@qcms.test");
    expect(neither.password).toMatch(/^dev-/);
  });

  it("keeps a shell QCMS_ADMIN_PASSWORD working, below the new name", () => {
    const shell = { QCMS_ADMIN_PASSWORD: "create-admin-value" };
    expect(bootstrapCredentials({}, shell).password).toBe("create-admin-value");
    expect(bootstrapCredentials(fromFile, shell).password).toBe("from-the-file");
    expect(
      bootstrapCredentials({}, { ...shell, QCMS_ADMIN_TEMP_PASSWORD: "new-name" }).password,
    ).toBe("new-name");
  });

  it("never reads QCMS_ADMIN_PASSWORD from the env file", () => {
    expect(bootstrapCredentials({ QCMS_ADMIN_PASSWORD: "in-the-file" }, {}).password).toMatch(
      /^dev-/,
    );
  });
});

describe("bannerOptionsFor", () => {
  const credentials = { email: "dev@qcms.test", password: "dev-secret-value" };

  it("returns the credentials for a created account", () => {
    expect(bannerOptionsFor("created", credentials)).toEqual({ credentials, promoted: false });
  });

  it("returns no credentials and promoted for a promoted account", () => {
    expect(bannerOptionsFor("promoted", credentials)).toEqual({
      credentials: undefined,
      promoted: true,
    });
  });

  it("returns no credentials and not promoted for any other outcome", () => {
    expect(bannerOptionsFor("skipped", credentials)).toEqual({
      credentials: undefined,
      promoted: false,
    });
  });
});

describe("teardownPlaceholders", () => {
  it("fills only what is genuinely absent", () => {
    expect(teardownPlaceholders(["A", "B"], { A: "real" }, {})).toEqual({
      B: "unused-during-teardown",
    });
  });

  it("fills nothing when the environment already has everything", () => {
    expect(teardownPlaceholders(["A"], {}, { A: "from-shell" })).toEqual({});
  });

  it("fills every required variable when there is no .env at all", () => {
    const filled = teardownPlaceholders(requiredVariables(), {}, {});
    expect(Object.keys(filled).sort()).toEqual([...requiredVariables()].sort());
  });
});

describe("pinNoticeLines", () => {
  it("names the rung the secret came from", () => {
    expect(pinNoticeLines({ source: "environment" })[0]).toContain("from your environment");
    expect(pinNoticeLines({ source: "file" })[0]).toContain(".env.dev-admin");
    expect(pinNoticeLines({ source: "generated" })[0]).toContain("generated and written");
  });

  it("says nothing extra when no mode was changed", () => {
    expect(pinNoticeLines({ source: "file" })).toHaveLength(1);
  });

  it("reports a tightened mode on its own line, naming the old one", () => {
    const lines = pinNoticeLines({ source: "file", tightenedFrom: "644" });
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain("644");
    expect(lines[1]).toContain("owner-only");
  });

  it("never prints the secret", () => {
    const text = pinNoticeLines({ source: "file", tightenedFrom: "644" }).join("\n");
    expect(text).not.toMatch(/=[A-Za-z0-9_-]{20,}/);
  });
});

describe("SUBCOMMANDS (issue #994)", () => {
  it("answers to the three seeding commands as well as up, down and fresh", () => {
    expect(Object.keys(SUBCOMMANDS)).toEqual([
      "up",
      "seed",
      "seed:clear",
      "seed:reset",
      "down",
      "fresh",
    ]);
  });

  it("derives the usage line from the table rather than restating it", () => {
    for (const command of Object.keys(SUBCOMMANDS)) expect(usageLine()).toContain(command);
  });

  it("counts every subcommand that removes a volume as a teardown", () => {
    expect([...TEARDOWN_SUBCOMMANDS].sort()).toEqual(["down", "fresh"]);
    for (const command of TEARDOWN_SUBCOMMANDS) expect(SUBCOMMANDS).toHaveProperty(command);
  });

  it("is what package.json's dev:* scripts invoke, with no orphan on either side", () => {
    const manifest = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    ) as { scripts: Record<string, string> };
    const wired = Object.entries(manifest.scripts)
      .filter(([, command]) => command.startsWith("node scripts/dev-compose.mjs "))
      .map(([name, command]) => [name, command.split(" ").at(-1)] as const);

    expect(wired.map(([, subcommand]) => subcommand).sort()).toEqual(
      Object.keys(SUBCOMMANDS).sort(),
    );
    for (const [name, subcommand] of wired) expect(name).toBe(`dev:${String(subcommand)}`);
  });
});

describe("seedNoticeLine", () => {
  it("says which of the three things is about to happen, and names the project", () => {
    expect(seedNoticeLine("seed", "qcms-local-stack-s3")).toContain("qcms-local-stack-s3");
    expect(seedNoticeLine("seed", "p")).toMatch(/seeding/u);
    expect(seedNoticeLine("clear", "p")).toMatch(/clearing/u);
    expect(seedNoticeLine("reset", "p")).toMatch(/clearing and reseeding/u);
  });
});

describe("assertTeardownSeatChosen", () => {
  const primary = mkdtempSync(join(tmpdir(), "qcms-primary-"));
  mkdirSync(join(primary, ".git"));
  const linked = mkdtempSync(join(tmpdir(), "qcms-linked-"));
  writeFileSync(join(linked, ".git"), "gitdir: elsewhere\n");
  afterAll(() => {
    rmSync(primary, { recursive: true, force: true });
    rmSync(linked, { recursive: true, force: true });
  });

  it("refuses an unset seat in the primary checkout and says how to proceed", () => {
    expect(() => {
      assertTeardownSeatChosen(primary, "pnpm dev:down");
    }).toThrow("QCMS_PORT_SEAT=0 pnpm dev:down");
    expect(() => {
      assertTeardownSeatChosen(primary, "pnpm dev:down", "  ");
    }).toThrow(/seat 0/);
  });

  it("accepts an explicit seat, including 0", () => {
    expect(() => {
      assertTeardownSeatChosen(primary, "pnpm dev:down", "0");
    }).not.toThrow();
    expect(() => {
      assertTeardownSeatChosen(primary, "pnpm dev:down", "3");
    }).not.toThrow();
  });

  it("keeps the linked-worktree rule", () => {
    expect(() => {
      assertTeardownSeatChosen(linked, "pnpm dev:down");
    }).toThrow(/linked git worktree/);
    expect(() => {
      assertTeardownSeatChosen(linked, "pnpm dev:down", "0");
    }).not.toThrow();
  });
});

describe("dev-compose teardown seat refusal", () => {
  const scripts = fileURLToPath(new URL(".", import.meta.url));
  const roots: string[] = [];
  afterAll(() => {
    for (const root of roots) rmSync(root, { recursive: true, force: true });
  });

  function primaryCheckout(): string {
    const root = mkdtempSync(join(tmpdir(), "qcms-dev-compose-"));
    roots.push(root);
    cpSync(scripts, join(root, "scripts"), { recursive: true });
    mkdirSync(join(root, ".git"));
    return root;
  }

  function runUnseated(root: string, args: string[]) {
    const environment = { ...process.env };
    delete environment.QCMS_PORT_SEAT;
    const result = spawnSync(
      process.execPath,
      [join(root, "scripts", "dev-compose.mjs"), ...args],
      { cwd: root, env: environment, encoding: "utf8" },
    );
    return { status: result.status, stderr: result.stderr };
  }

  it("refuses down with no seat in the primary checkout before anything spawns", () => {
    const { status, stderr } = runUnseated(primaryCheckout(), ["down"]);
    expect(status).toBe(1);
    expect(stderr).toContain("QCMS_PORT_SEAT=0 pnpm dev:down");
    expect(stderr).not.toContain("removing project");
    expect(stderr).not.toMatch(/\n\s+at /);
  });

  it("refuses fresh the same way, because it takes the stack down before it brings it up", () => {
    const { status, stderr } = runUnseated(primaryCheckout(), ["fresh"]);
    expect(status).toBe(1);
    expect(stderr).toContain("QCMS_PORT_SEAT=0 pnpm dev:fresh");
    expect(stderr).not.toContain("removing project");
    expect(stderr).not.toMatch(/\n\s+at /);
  });

  it("does not subject up to the teardown refusal", () => {
    const { stderr } = runUnseated(primaryCheckout(), ["up"]);
    expect(stderr).not.toContain("would target seat 0");
  });
});
