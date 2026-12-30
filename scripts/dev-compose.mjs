// @ts-check
/**
 * Drives the solo topology (`docker-compose.yml`) with the toolbox overlay. It has its own Postgres,
 * so the bootstrap runs `create-admin` in this stack's own `api` container. A linked worktree with no
 * `QCMS_PORT_SEAT` is refused: a wrong project name makes `down --volumes` delete another lane's stack.
 */

import { closeSync, fchmodSync, fstatSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { createFirstAdmin, generatePassword } from "./compose-admin.mjs";
import { databaseUrlFor, seedFixtures } from "./compose-seed.mjs";
import { CommandFailed, DOCKER, REPOSITORY_ROOT, runProcess } from "./docker.mjs";
import { isInDockerContainer } from "./docker-host.mjs";
import {
  assertPortSeatChosen,
  assertTeardownSeatChosen,
  localStackProjectName,
  resolvePortSeat,
  stablePort,
} from "./ports.mjs";

export const COMPOSE_FILES = ["docker-compose.yml", "docker-compose.dev-tools.yml"];

/**
 * Named explicitly rather than left to Compose's implicit load, so the error when it is
 * missing names it. `QCMS_DB_VIEWER_PASSWORD` is documented in `docs/DEVELOPER_GUIDE.md`
 * rather than in the template.
 */
export const ENV_FILE = ".env";

/**
 * Separate from `.env`, which a developer may re-copy from the template: this is the one
 * value that must not change once an account has enrolled.
 */
export const ADMIN_SECRET_FILE = ".env.dev-admin";

export const SUPPLIED_VARIABLES = [
  "QCMS_PORTAL_BASE_URL",
  "QCMS_ADMIN_BASE_URL",
  "QCMS_ADMIN_AUTH_SECRET",
];

/**
 * Use the reserved .test namespace so bootstrap mail cannot target a public recipient.
 */
const DEFAULT_ADMIN_EMAIL = "dev@qcms.test";

/**
 * @param {string} text
 * @returns {string[]}
 */
export function requiredVariablesIn(text) {
  const found = new Set();
  for (const match of text.matchAll(/\$\{([A-Z0-9_]+):\?/g)) found.add(match[1]);
  return [...found];
}

/**
 * @param {readonly string[]} [files]
 * @returns {string[]}
 */
export function requiredVariables(files = COMPOSE_FILES) {
  const supplied = new Set(SUPPLIED_VARIABLES);
  const names = new Set();
  for (const file of files)
    for (const name of requiredVariablesIn(readFileSync(join(REPOSITORY_ROOT, file), "utf8")))
      if (!supplied.has(name)) names.add(name);
  return [...names];
}

/**
 * Deliberately naive, and not Compose's full `.env` grammar: Compose reads the file
 * itself, so a misread here only makes the preflight lenient, never the stack wrong.
 *
 * @param {string} text
 * @returns {Record<string, string>}
 */
export function parseEnvFile(text) {
  /** @type {Record<string, string>} */
  const values = {};
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator <= 0) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (value.length >= 2 && (value.startsWith('"') || value.startsWith("'")))
      if (value.endsWith(value.charAt(0))) value = value.slice(1, -1);
    values[key] = value;
  }
  return values;
}

/**
 * @param {readonly string[]} required
 * @param {Record<string, string | undefined>} fileValues
 * @param {NodeJS.ProcessEnv} environment
 * @returns {string[]}
 */
export function missingVariables(required, fileValues, environment) {
  return required.filter((name) => {
    const value = environment[name] ?? fileValues[name] ?? "";
    return value.trim() === "";
  });
}

/**
 * No value is ever invented here, which is a control rather than an omission: the viewer
 * password is undefaulted in the overlay so a read-only database client cannot be stood
 * up by accident, and a default picked here would put one in everybody's stack.
 *
 * @param {readonly string[]} missing
 * @param {boolean} envFileExists
 * @returns {string}
 */
export function preflightMessage(missing, envFileExists) {
  const lines = [
    `pnpm dev:up needs ${String(missing.length)} more value(s) before Compose can start the stack:`,
    "",
    ...missing.map((name) => `  - ${name}`),
    "",
  ];
  if (!envFileExists) {
    lines.push(
      `There is no ${ENV_FILE} yet. Start from the operator template and fill in every secret:`,
      "",
      `  cp .env.compose.example ${ENV_FILE}`,
      "",
    );
  }
  lines.push(
    `Every value above belongs in ${ENV_FILE} (or in your shell, which wins over the file).`,
    "All but one are described in .env.compose.example.",
    "",
    "QCMS_DB_VIEWER_PASSWORD is the exception and is NOT in that template: it is the",
    "password for the read-only role the toolbox's database viewer connects as, so it",
    "is a developer's value rather than an operator's, and docs/DEVELOPER_GUIDE.md is",
    "where it is documented. Nothing in this repo picks one for you, deliberately.",
    "",
    `  echo "QCMS_DB_VIEWER_PASSWORD=$(openssl rand -hex 24)" >> ${ENV_FILE}`,
  );
  return lines.join("\n");
}

const GROUP_AND_OTHER = 0o077;

const OWNER_ONLY = 0o600;

/**
 * One descriptor for both halves, avoiding a check-then-use race (CodeQL `js/file-system-race`). Only
 * `ENOENT` means "no pin yet"; anything else is rethrown, because regenerating would overwrite a secret.
 *
 * @param {string} path
 * @returns {{ secret: string; tightenedFrom?: string } | undefined}
 */
function readAndSecurePinFile(path) {
  /** @type {number} */
  let handle;
  try {
    handle = openSync(path, "r");
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === "ENOENT") return undefined;
    throw error;
  }
  try {
    const text = readFileSync(handle, "utf8");
    const mode = fstatSync(handle).mode & 0o777;
    /** @type {string | undefined} */
    let tightenedFrom;
    if ((mode & GROUP_AND_OTHER) !== 0) {
      // Preserve the owner's own bits rather than forcing 0600: a file deliberately made
      // 0400 asked for read-only, and tightening must never add a write bit back.
      fchmodSync(handle, mode & 0o700);
      tightenedFrom = mode.toString(8);
    }
    const secret = (parseEnvFile(text).QCMS_ADMIN_AUTH_SECRET ?? "").trim();
    return tightenedFrom === undefined ? { secret } : { secret, tightenedFrom };
  } finally {
    closeSync(handle);
  }
}

/**
 * `open`'s `mode` applies only when the call creates the file and is ignored on one that
 * exists, which is exactly the regenerate path, so the permission is set afterwards and
 * on the descriptor rather than on the name.
 *
 * @param {string} path
 * @param {string} secret
 * @returns {void}
 */
function writePinFile(path, secret) {
  const handle = openSync(path, "w", OWNER_ONLY);
  try {
    writeFileSync(
      handle,
      [
        "# Generated by pnpm dev:up. Gitignored.",
        "#",
        "# better-auth encrypts the enrolled TOTP secret under this value and decrypts with",
        "# whatever it holds at the time, so changing it makes an existing authenticator",
        "# permanently unverifiable and costs a recovery code per restart. Keep it.",
        `QCMS_ADMIN_AUTH_SECRET=${secret}`,
        "",
      ].join("\n"),
    );
    fchmodSync(handle, OWNER_ONLY);
  } finally {
    closeSync(handle);
  }
}

/**
 * Left unset, the API generates a fresh secret every boot and the enrolled TOTP secret would become
 * unverifiable. `.env` is not a rung, since re-copying the template would overwrite a pinned secret.
 * The file is made owner-only on every path, because `mode` is ignored on an existing file.
 *
 * @param {object} [io]
 * @param {NodeJS.ProcessEnv} [io.environment]
 * @param {string} [io.path]
 * @returns {{ secret: string; source: "environment" | "file" | "generated"; tightenedFrom?: string }}
 */
export function pinAdminAuthSecret({
  environment = process.env,
  path = join(REPOSITORY_ROOT, ADMIN_SECRET_FILE),
} = {}) {
  const ambient = (environment.QCMS_ADMIN_AUTH_SECRET ?? "").trim();
  if (ambient !== "") return { secret: ambient, source: "environment" };

  const stored = readAndSecurePinFile(path);
  if (stored !== undefined && stored.secret !== "")
    return stored.tightenedFrom === undefined
      ? { secret: stored.secret, source: "file" }
      : { secret: stored.secret, source: "file", tightenedFrom: stored.tightenedFrom };

  const secret = randomBytes(32).toString("base64url");
  writePinFile(path, secret);
  return { secret, source: "generated" };
}

/**
 * Names the variable, the file and the mode, and never the value.
 *
 * @param {{ source: "environment" | "file" | "generated"; tightenedFrom?: string }} pin
 * @param {string} [file]
 * @returns {string[]}
 */
export function pinNoticeLines(pin, file = ADMIN_SECRET_FILE) {
  const lines = [
    {
      environment: "QCMS_ADMIN_AUTH_SECRET taken from your environment (pinned by you).",
      file: `QCMS_ADMIN_AUTH_SECRET read from ${file} (pinned by an earlier run).`,
      generated: `QCMS_ADMIN_AUTH_SECRET generated and written to ${file} (gitignored). Keep it: an enrolled authenticator stops verifying if it changes.`,
    }[pin.source],
  ];
  if (pin.tightenedFrom !== undefined)
    lines.push(
      `${file} was mode ${pin.tightenedFrom}, which lets other users on this machine read ` +
        "a secret. Tightened it to owner-only. Nothing else was changed.",
    );
  return lines;
}

/**
 * @param {number} [seat]
 * @returns {{ portal: number; admin: number; observability: number; dbViewer: number }}
 */
export function seatPorts(seat) {
  return {
    portal: stablePort("portal", seat),
    admin: stablePort("admin", seat),
    observability: stablePort("observability", seat),
    dbViewer: stablePort("dbViewer", seat),
  };
}

/**
 * An address rather than `localhost`, which can resolve to `::1`: Compose publishes on
 * IPv4 loopback only, and macOS AirPlay Receiver answers on port 7000 over IPv6.
 *
 * @param {number} port
 * @returns {string}
 */
function loopbackUrl(port) {
  return `http://127.0.0.1:${String(port)}`;
}

/**
 * better-auth trusts the admin origin only, so a base URL that disagrees with the published port
 * redirects forever. The bind address is forced to loopback: this stack prints a plaintext
 * administrator credential and runs a Grafana with `admin`/`admin`.
 *
 * @param {object} options
 * @param {{ portal: number; admin: number; observability: number; dbViewer: number }} options.ports
 * @param {string} options.adminAuthSecret
 * @returns {Record<string, string>}
 */
export function devStackEnvironmentOverrides({ ports, adminAuthSecret }) {
  return {
    QCMS_PORTAL_PORT: String(ports.portal),
    QCMS_ADMIN_PORT: String(ports.admin),
    QCMS_OBSERVABILITY_PORT: String(ports.observability),
    QCMS_DB_VIEWER_PORT: String(ports.dbViewer),
    QCMS_PORTAL_BASE_URL: loopbackUrl(ports.portal),
    QCMS_ADMIN_BASE_URL: loopbackUrl(ports.admin),
    QCMS_BIND_ADDRESS: "127.0.0.1",
    QCMS_ADMIN_AUTH_SECRET: adminAuthSecret,
  };
}

/**
 * The only credential on screen is the local administrator one this command created:
 * never the database password, the link or session keys, or the internal token.
 *
 * @param {object} options
 * @param {{ portal: number; admin: number; observability: number; dbViewer: number }} options.ports
 * @param {string} options.project
 * @param {{ email: string; password: string } | undefined} options.credentials
 * @param {boolean} options.inContainer
 * @param {boolean} [options.promoted]
 * @param {number} [options.seat]
 * @param {string} [options.portalEnvironments]
 * @returns {string[]}
 */
export function devStackBannerLines({
  ports,
  project,
  credentials,
  inContainer,
  promoted = false,
  seat = 0,
  portalEnvironments = "",
}) {
  const down = `QCMS_PORT_SEAT=${String(seat)} pnpm dev:down`;
  const lines = [
    "",
    "==================================================================",
    `  The stack is up (Compose project ${project}).`,
    "",
    `      Admin      ${loopbackUrl(ports.admin)}`,
    `      Portal     ${loopbackUrl(ports.portal)}`,
    `      Grafana    ${loopbackUrl(ports.observability)}`,
    `      pgweb      ${loopbackUrl(ports.dbViewer)}`,
    "",
  ];

  if (promoted) {
    lines.push(
      "  An existing account was promoted to Site administrator. Its existing password",
      `  applies; none was generated. To start over, run ${down} and then pnpm dev:up.`,
      "",
    );
  } else if (credentials === undefined) {
    lines.push(
      "  This stack already had an administrator, so none was created (SEC-1: the",
      "  bootstrap command only runs on a deployment with no Site administrator, and that refusal",
      "  is correct). Sign in with the credential from when it was created, or run",
      `  ${down} and then pnpm dev:up for a fresh database and a fresh account.`,
      "",
    );
  } else {
    const signInUrl = new URL("/sign-in", loopbackUrl(ports.admin));
    signInUrl.search = new URLSearchParams(credentials).toString();
    lines.push(
      "  Sign in to the admin with the account this run created:",
      "",
      `      email     ${credentials.email}`,
      `      password  ${credentials.password}`,
      `      Login     ${signInUrl.href}`,
      "",
      "  It is printed so you can sign in: a generated password is saved nowhere. This",
      "  is a local, loopback-only stack, which is the whole reason that is acceptable.",
      "",
      "  Have an authenticator app open. First sign-in forces TOTP enrolment before",
      "  anything else (SEC-1), and the recovery codes are shown exactly once.",
      "",
    );
  }

  lines.push(
    "  Grafana logs in with admin / admin (the image's own default). Its QCMS",
    "  Observability home dashboard shows qcms-admin, qcms-portal and qcms-api.",
    "  Explore -> Loki remains available for ad-hoc LogQL queries.",
    "  Trace-correlated records link to Tempo; requestId follows a call across apps.",
    "  Exported fields are a strict SEC-13 allowlist: no answers, PII or secrets.",
    "",
    "  Nothing persists in the dashboard either (the overlay declares no volumes),",
    "  and the first request after a cold start may be missing: lgtm takes tens of",
    "  seconds to accept OTLP and the earliest spans exhaust their retry budget.",
    "",
  );

  if (!servesNonProd(portalEnvironments)) {
    lines.push(
      "  The portal serves Production only, so a version published to test has no",
      "  address yet. To open its secure links, set QCMS_PORTAL_ENVIRONMENTS=test in",
      `  ${ENV_FILE} and run pnpm dev:up again.`,
      "",
    );
  }

  if (inContainer) {
    lines.push(
      "  You are inside the dev container, so these ports are published on the HOST's",
      "  loopback (Compose drives the host daemon, ADR-29). Open them in a browser on",
      "  the host; they are not reachable from this container's own loopback.",
      "",
    );
  }

  lines.push(
    `  Stop and remove everything (containers, network, volumes):  ${down}`,
    "==================================================================",
    "",
  );
  return lines;
}

/** The portal's own name rule, so an entry the portal ignores does not hide the hint. */
const ENVIRONMENT_NAME = /^[a-z][a-z0-9]*$/;

/**
 * @param {string} raw
 * @returns {boolean}
 */
function servesNonProd(raw) {
  return raw
    .split(",")
    .map((name) => name.trim().toLowerCase())
    .some((name) => name !== "prod" && ENVIRONMENT_NAME.test(name));
}

class UsageError extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = "UsageError";
  }
}

const project = process.env.COMPOSE_PROJECT_NAME ?? localStackProjectName();

/**
 * `--env-file` is attached only when the file is there, because Compose errors on a
 * missing one and `down` has to keep working in exactly that state.
 *
 * @param {boolean} hasEnvFile
 * @returns {string[]}
 */
function composeArgs(hasEnvFile) {
  const args = ["compose", "--project-name", project];
  if (hasEnvFile) args.push("--env-file", ENV_FILE);
  for (const file of COMPOSE_FILES) args.push("--file", file);
  return args;
}

/**
 * @param {Record<string, string>} overrides
 * @returns {NodeJS.ProcessEnv}
 */
function composeEnvironment(overrides) {
  return { ...process.env, ...overrides };
}

/** @param {string} message */
function log(message) {
  process.stdout.write(`[dev-stack] ${message}\n`);
}

/**
 * One read rather than `existsSync` then `readFileSync`, which is a check-then-use race.
 * The same answer decides whether `--env-file` is passed, so the two cannot disagree.
 *
 * @returns {{ exists: boolean; values: Record<string, string> }}
 */
function envFileState() {
  let text;
  try {
    text = readFileSync(join(REPOSITORY_ROOT, ENV_FILE), "utf8");
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === "ENOENT")
      return { exists: false, values: {} };
    throw error;
  }
  return { exists: true, values: parseEnvFile(text) };
}

/** @param {{ exists: boolean, values: Record<string, string> }} state */
function preflight({ exists, values }) {
  const missing = missingVariables(requiredVariables(), values, process.env);
  if (missing.length > 0) throw new UsageError(preflightMessage(missing, exists));
}

/**
 * Compose interpolates the same files going down as going up, so an edited or deleted
 * `.env` would make `down` fail on a `:?` variable and leave a running stack no
 * documented command stops. Nothing on the teardown path reads these values: what
 * Compose removes comes from the project label and the volume and network declarations.
 *
 * @param {readonly string[]} required
 * @param {Record<string, string | undefined>} fileValues
 * @param {NodeJS.ProcessEnv} environment
 * @returns {Record<string, string>}
 */
export function teardownPlaceholders(required, fileValues, environment) {
  /** @type {Record<string, string>} */
  const filled = {};
  for (const name of missingVariables(required, fileValues, environment))
    filled[name] = "unused-during-teardown";
  return filled;
}

/**
 * Never a value written in this repository: a committed credential is a credential in every
 * clone. A developer's own comes from their shell or their gitignored `.env`, else one is
 * generated. `QCMS_ADMIN_PASSWORD` is `create-admin`'s bootstrap name, read from the shell
 * only, because the operator reference says it never belongs in `.env`.
 *
 * @param {Record<string, string | undefined>} fileValues
 * @param {NodeJS.ProcessEnv} [environment]
 * @returns {{ email: string; password: string }}
 */
export function bootstrapCredentials(fileValues, environment = process.env) {
  /** @param {string | undefined} value */
  const set = (value) => (value?.trim() ? value : undefined);
  return {
    email:
      environment.QCMS_ADMIN_EMAIL?.trim() ||
      fileValues.QCMS_ADMIN_EMAIL?.trim() ||
      DEFAULT_ADMIN_EMAIL,
    password:
      set(environment.QCMS_ADMIN_TEMP_PASSWORD) ??
      set(fileValues.QCMS_ADMIN_TEMP_PASSWORD) ??
      set(environment.QCMS_ADMIN_PASSWORD) ??
      generatePassword("dev-"),
  };
}

/**
 * @param {string} outcome
 * @param {{ email: string; password: string }} credentials
 * @returns {{ credentials: { email: string; password: string } | undefined; promoted: boolean }}
 */
export function bannerOptionsFor(outcome, credentials) {
  return {
    credentials: outcome === "created" ? credentials : undefined,
    promoted: outcome === "promoted",
  };
}

export function up() {
  const envFile = envFileState();
  preflight(envFile);
  const pin = pinAdminAuthSecret();
  for (const line of pinNoticeLines(pin)) log(line);

  const ports = seatPorts();
  const environment = composeEnvironment(
    devStackEnvironmentOverrides({ ports, adminAuthSecret: pin.secret }),
  );

  const compose = composeArgs(envFile.exists);
  log(`bringing up ${COMPOSE_FILES.join(" + ")} as project ${project} ...`);
  runProcess(DOCKER, [...compose, "up", "--detach", "--build", "--wait"], environment);

  const credentials = bootstrapCredentials(envFile.values);
  const outcome = createFirstAdmin({ compose, credentials, environment });

  process.stdout.write(
    devStackBannerLines({
      ports,
      project,
      ...bannerOptionsFor(outcome, credentials),
      inContainer: isInDockerContainer(),
      seat: resolvePortSeat(process.env.QCMS_PORT_SEAT),
      portalEnvironments:
        process.env.QCMS_PORTAL_ENVIRONMENTS ?? envFile.values["QCMS_PORTAL_ENVIRONMENTS"] ?? "",
    }).join("\n") + "\n",
  );
}

/**
 * @param {"seed" | "clear" | "reset"} mode
 * @param {string} name
 * @returns {string}
 */
export function seedNoticeLine(mode, name) {
  return {
    seed: `seeding the sample question library and form into project ${name} ...`,
    clear: `clearing the seeded questions and form from project ${name} ...`,
    reset: `clearing and reseeding the sample data in project ${name} ...`,
  }[mode];
}

/**
 * Run the sample-data loader against the running stack (`pnpm dev:seed`, `:clear`, `:reset`). The URL
 * is composed from this stack's own variables and dials `postgres:5432`, so `clear` cannot name any
 * other database. Preflights like `up`, because the credential is read for real.
 *
 * @param {"seed" | "clear" | "reset"} [mode]
 */
export function seed(mode = "seed") {
  const envFile = envFileState();
  preflight(envFile);

  const environment = composeEnvironment(
    devStackEnvironmentOverrides({
      ports: seatPorts(),
      // Never used on this path, but Compose interpolates the whole file whatever is
      // being run, so it has to be present rather than absent.
      adminAuthSecret: pinAdminAuthSecret().secret,
    }),
  );

  log(seedNoticeLine(mode, project));
  seedFixtures({
    compose: composeArgs(envFile.exists),
    databaseUrl: databaseUrlFor({ ...envFile.values, ...process.env }),
    environment,
    mode,
  });
}

export function down() {
  // No preflight: a teardown that refuses because a value went missing leaves a running
  // stack the documented command cannot stop.
  const envFile = envFileState();
  const environment = composeEnvironment({
    ...teardownPlaceholders(requiredVariables(), envFile.values, process.env),
    ...devStackEnvironmentOverrides({
      ports: seatPorts(),
      adminAuthSecret: "unused-during-teardown",
    }),
  });
  // The same project and file list the `up` used, or this removes nothing. `--volumes`
  // takes this stack's database; `--remove-orphans` takes the overlay's containers.
  log(`removing project ${project} (containers, network, volumes, orphans) ...`);
  runProcess(
    DOCKER,
    [...composeArgs(envFile.exists), "down", "--volumes", "--remove-orphans"],
    environment,
  );
}

/**
 * A `UsageError` would have its one useful line buried by a stack trace, and a
 * `CommandFailed` means Compose already printed the real reason immediately above.
 * Everything else is unexpected and keeps its stack.
 *
 * @param {unknown} error
 * @returns {string}
 */
function describe(error) {
  if (error instanceof UsageError || error instanceof CommandFailed) return error.message;
  if (error instanceof Error) return error.stack ?? error.message;
  return String(error);
}

/**
 * The stack this seat's lane owns, taken down with its database and brought back. One named
 * command, because the assistant review's `seed.reset: fresh` otherwise asks a lane to drop a
 * Docker volume by hand, which is not a thing a lane can be given. It removes volumes, so it
 * names its seat even in the primary checkout: see {@link TEARDOWN_SUBCOMMANDS}.
 */
export function fresh() {
  down();
  up();
}

/** @type {Record<string, () => void>} */
export const SUBCOMMANDS = {
  up,
  seed: () => {
    seed("seed");
  },
  "seed:clear": () => {
    seed("clear");
  },
  "seed:reset": () => {
    seed("reset");
  },
  down,
  fresh,
};

/** Subcommands that remove volumes, and so must name their seat even in the primary checkout. */
export const TEARDOWN_SUBCOMMANDS = new Set(["down", "fresh"]);

export function usageLine() {
  return `Usage: node scripts/dev-compose.mjs <${Object.keys(SUBCOMMANDS).join("|")}>`;
}

function main() {
  const command = process.argv[2] ?? "";
  const run = Object.hasOwn(SUBCOMMANDS, command) ? SUBCOMMANDS[command] : undefined;
  if (run === undefined) throw new UsageError(usageLine());
  // Before anything is spawned, for every subcommand: a silent fallback to seat 0 from
  // a worktree picks another lane's project name, and `down` deletes what it finds.
  try {
    const guard = TEARDOWN_SUBCOMMANDS.has(command)
      ? assertTeardownSeatChosen
      : assertPortSeatChosen;
    guard(REPOSITORY_ROOT, `pnpm dev:${command}`);
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
  run();
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error) {
    process.exitCode = error instanceof CommandFailed ? error.status : 1;
    process.stderr.write(`${describe(error)}\n`);
  }
}
