// @ts-check
/**
 * Resets the dev database behind `pnpm dev:admin` and `pnpm dev:portal`: the `docker-compose.dev.yml`
 * project for one named seat, removed with its volumes and brought back empty. It removes volumes, so
 * the seat is never defaulted and the project name is checked rather than taken from the environment.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { CommandFailed, DOCKER, REPOSITORY_ROOT, runProcess } from "./docker.mjs";
import {
  DEFAULT_PORT_SEAT,
  MAX_PORT_SEAT,
  MIN_PORT_SEAT,
  PORT_SEAT_ENV_VAR,
  assertTeardownSeatChosen,
  composeProjectName,
  resolvePortSeat,
  stablePort,
} from "./ports.mjs";

export const COMPOSE_FILE = "docker-compose.dev.yml";

export const COMMAND = "pnpm dev:admin:fresh";

export const DRY_RUN_FLAG = "--dry-run";

export const SEAT_ZERO_FLAG = "--confirm-seat-0";

export class UsageError extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = "UsageError";
  }
}

export function usageLine() {
  return `Usage: ${PORT_SEAT_ENV_VAR}=<${String(MIN_PORT_SEAT)}-${String(MAX_PORT_SEAT)}> ${COMMAND} [${DRY_RUN_FLAG}] [${SEAT_ZERO_FLAG}]`;
}

/**
 * @param {readonly string[]} argv
 * @returns {{ dryRun: boolean; confirmSeatZero: boolean }}
 */
export function parseFlags(argv) {
  let dryRun = false;
  let confirmSeatZero = false;
  for (const argument of argv) {
    if (argument === DRY_RUN_FLAG) dryRun = true;
    else if (argument === SEAT_ZERO_FLAG) confirmSeatZero = true;
    else throw new UsageError(`${COMMAND}: unknown argument "${argument}".\n${usageLine()}`);
  }
  return { dryRun, confirmSeatZero };
}

/**
 * @param {string} line
 * @returns {string}
 */
function withoutComment(line) {
  const at = /(?:^|\s)#/.exec(line);
  return at === null ? line : line.slice(0, at.index);
}

/**
 * @param {string} value
 * @returns {string}
 */
function unquote(value) {
  const quoted = /^(["'])(.*)\1$/.exec(value.trim());
  return quoted === null ? value.trim() : (quoted[2] ?? "");
}

/**
 * @typedef {object} DeclaredVolume
 * @property {string} key the name under `volumes:`
 * @property {string} [name] a `name:` override, which Compose uses verbatim
 * @property {boolean} external
 */

/**
 * Reads the top-level `volumes:` block: its own keys, a `name:` override and `external: true`. It
 * covers the shapes this file and its neighbours use, not all of YAML, so what Compose removes is
 * Compose's answer and this is the declaration the dry run reports.
 *
 * @param {string} text
 * @returns {DeclaredVolume[]}
 */
export function declaredVolumes(text) {
  /** @type {DeclaredVolume[]} */
  const entries = [];
  let inBlock = false;
  /** @type {number | undefined} */
  let keyIndent;
  /** @type {DeclaredVolume | undefined} */
  let current;
  for (const raw of text.split("\n")) {
    const line = withoutComment(raw).replace(/\s+$/, "");
    if (line.trim() === "") continue;
    const indent = line.length - line.trimStart().length;
    if (!inBlock) {
      if (/^volumes:\s*$/.test(line)) inBlock = true;
      continue;
    }
    if (indent === 0) break;
    if (keyIndent === undefined) keyIndent = indent;
    if (indent > keyIndent) {
      const nested = /^(["']?)([A-Za-z0-9][\w.-]*)\1\s*:\s*(.*)$/.exec(line.trim());
      if (nested === null || current === undefined) continue;
      const value = unquote(nested[3] ?? "");
      if (nested[2] === "name" && value !== "") current.name = value;
      if (nested[2] === "external") current.external = /^(true|yes|on)$/i.test(value);
      continue;
    }
    const entry = /^(["']?)([A-Za-z0-9][\w.-]*)\1\s*:/.exec(line.trim());
    if (entry === null) break;
    current = { key: entry[2] ?? "", external: false };
    entries.push(current);
  }
  return entries;
}

/**
 * Compose names a volume `<project>_<key>` unless the declaration overrides it, and leaves an
 * external one alone, so those are reported apart from what the reset takes.
 *
 * @param {string} project
 * @param {readonly DeclaredVolume[]} declared
 * @returns {{ removed: string[]; external: string[] }}
 */
export function projectVolumeNames(project, declared) {
  /** @type {{ removed: string[]; external: string[] }} */
  const names = { removed: [], external: [] };
  for (const volume of declared)
    names[volume.external ? "external" : "removed"].push(volume.name ?? `${project}_${volume.key}`);
  return names;
}

/**
 * The one project this command may remove. The shape is restated here rather than trusted from
 * `scripts/ports.mjs` alone: a changed formula there would otherwise name another lane's stack.
 *
 * @param {number} seat
 * @param {string} [fromPorts]
 * @returns {string}
 */
export function devProjectName(seat, fromPorts = composeProjectName(seat)) {
  const expected = seat === DEFAULT_PORT_SEAT ? "qcms-dev" : `qcms-dev-s${String(seat)}`;
  if (fromPorts !== expected) {
    throw new UsageError(
      [
        `${COMMAND} refuses to run: the Compose project for seat ${String(seat)} is not the one`,
        `this command is allowed to remove.`,
        "",
        `  scripts/ports.mjs  ${fromPorts}`,
        `  dev:admin project  ${expected}`,
        "",
        "Removing volumes under a project this command does not recognise could take another",
        "stack's database. Reconcile the two before running it. See docs/PORTS.md.",
      ].join("\n"),
    );
  }
  return expected;
}

/**
 * @param {number} seat
 * @returns {string}
 */
export function seatZeroMessage(seat) {
  return [
    `${PORT_SEAT_ENV_VAR}=${String(seat)} names the default stack, which is the one a developer`,
    "lives in: a long-running admin, an enrolled authenticator and its data.",
    "",
    `${COMMAND} removes that database, so seat ${String(seat)} needs a second yes:`,
    "",
    `  ${PORT_SEAT_ENV_VAR}=${String(seat)} ${COMMAND} ${SEAT_ZERO_FLAG}`,
    "",
    `Add ${DRY_RUN_FLAG} first to see what that would remove. Any other seat needs no flag.`,
  ].join("\n");
}

/**
 * @param {string} named
 * @param {string} project
 * @returns {string}
 */
export function projectMismatchMessage(named, project) {
  return [
    `COMPOSE_PROJECT_NAME is "${named}", which is not this seat's dev:admin project.`,
    "",
    `  this environment  ${named}`,
    `  would be removed  ${project}`,
    "",
    `${COMMAND} removes containers and volumes, so it only ever runs against the project`,
    "the seat names. Unset the variable, or pick the seat whose project you mean.",
  ].join("\n");
}

/**
 * @param {number} seat
 * @returns {string}
 */
export function seatZeroFlagMessage(seat) {
  return [
    `${SEAT_ZERO_FLAG} says "yes, seat 0", and this run named seat ${String(seat)}.`,
    "",
    `Only seat 0 takes a second confirmation. Drop the flag, and check with`,
    "`docker compose ls` that no other lane is on this seat before running it.",
  ].join("\n");
}

/**
 * @typedef {object} ResetPlan
 * @property {number} seat
 * @property {string} project
 * @property {string[]} volumes
 * @property {string[]} externalVolumes
 * @property {string} dbPort
 * @property {boolean} dryRun
 */

/**
 * Every refusal happens here, before anything is spawned.
 *
 * @param {object} [options]
 * @param {readonly string[]} [options.argv]
 * @param {NodeJS.ProcessEnv} [options.environment]
 * @param {string} [options.repoRoot]
 * @returns {ResetPlan}
 */
export function planReset({
  argv = [],
  environment = process.env,
  repoRoot = REPOSITORY_ROOT,
} = {}) {
  const flags = parseFlags(argv);
  const raw = environment[PORT_SEAT_ENV_VAR];
  try {
    assertTeardownSeatChosen(repoRoot, COMMAND, raw);
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
  const seat = resolvePortSeat(raw);
  if (seat === DEFAULT_PORT_SEAT && !flags.confirmSeatZero)
    throw new UsageError(seatZeroMessage(seat));
  if (seat !== DEFAULT_PORT_SEAT && flags.confirmSeatZero)
    throw new UsageError(seatZeroFlagMessage(seat));

  const project = devProjectName(seat);
  const named = (environment.COMPOSE_PROJECT_NAME ?? "").trim();
  if (named !== "" && named !== project)
    throw new UsageError(projectMismatchMessage(named, project));

  const declared = declaredVolumes(readFileSync(join(repoRoot, COMPOSE_FILE), "utf8"));
  const volumes = projectVolumeNames(project, declared);
  if (volumes.removed.length === 0)
    throw new UsageError(
      `${COMPOSE_FILE} declares no removable top-level volume for project ${project}, so ${COMMAND} would reset nothing.`,
    );

  return {
    seat,
    project,
    volumes: volumes.removed,
    externalVolumes: volumes.external,
    dbPort: environment.QCMS_DB_PORT?.trim() || String(stablePort("postgres", seat)),
    dryRun: flags.dryRun,
  };
}

/**
 * @param {ResetPlan} plan
 * @returns {string[]}
 */
export function downArgs(plan) {
  return [
    "compose",
    "--project-name",
    plan.project,
    "--file",
    COMPOSE_FILE,
    "down",
    "--volumes",
    "--remove-orphans",
  ];
}

/**
 * @param {ResetPlan} plan
 * @returns {string[]}
 */
export function upArgs(plan) {
  return [
    "compose",
    "--project-name",
    plan.project,
    "--file",
    COMPOSE_FILE,
    "up",
    "--detach",
    "--wait",
  ];
}

/**
 * The values `scripts/dev-stack.mjs` brings this stack up with, down to deferring to a supplied
 * `QCMS_DB_PORT`, so the container the reset leaves is the one `pnpm dev:admin` would have created.
 *
 * @param {ResetPlan} plan
 * @param {NodeJS.ProcessEnv} [environment]
 * @returns {NodeJS.ProcessEnv}
 */
export function composeEnvironment(plan, environment = process.env) {
  return {
    ...environment,
    QCMS_DB_PORT: plan.dbPort,
    QCMS_DB_USER: environment.QCMS_DB_USER ?? "qcms",
    QCMS_DB_PASSWORD: environment.QCMS_DB_PASSWORD ?? "qcms",
    QCMS_DB_NAME: environment.QCMS_DB_NAME ?? "qcms",
  };
}

/**
 * @param {ResetPlan} plan
 * @param {NodeJS.ProcessEnv} [environment]
 * @returns {string[]}
 */
export function dryRunLines(plan, environment = process.env) {
  const lines = [
    "",
    `${COMMAND} ${DRY_RUN_FLAG}: nothing was removed.`,
    "",
    `  seat             ${String(plan.seat)}`,
    `  compose file     ${COMPOSE_FILE}`,
    `  compose project  ${plan.project}`,
    `  volumes removed  ${plan.volumes.join(", ")}`,
    `  brought back on  port ${plan.dbPort}`,
  ];
  if (plan.externalVolumes.length > 0)
    lines.push(`  left alone       ${plan.externalVolumes.join(", ")} (declared external)`);
  for (const name of ["DOCKER_HOST", "DOCKER_CONTEXT"]) {
    const value = (environment[name] ?? "").trim();
    if (value !== "") lines.push(`  ${name.padEnd(16)} ${value}`);
  }
  lines.push(
    "",
    "  would run:",
    `    ${DOCKER} ${downArgs(plan).join(" ")}`,
    `    ${DOCKER} ${upArgs(plan).join(" ")}`,
    "",
    `  Both commands name project ${plan.project}, so nothing outside it is touched: no`,
    "  other seat, and not the solo Compose stack or the full-stack e2e stack.",
    `  Compose decides what goes with --volumes; the list above is what ${COMPOSE_FILE}`,
    "  declares for this project.",
    "",
  );
  return lines;
}

/**
 * @param {ResetPlan} plan
 * @returns {string[]}
 */
export function doneLines(plan) {
  return [
    "",
    `  Project ${plan.project} is back up on port ${plan.dbPort} with an empty database:`,
    `  ${plan.volumes.join(", ")} went with it.`,
    "",
    "  It holds no schema and no account yet. Start the stack to migrate and seed it, then",
    "  create the first administrator (docs/DEVELOPER_GUIDE.md):",
    "",
    `      ${PORT_SEAT_ENV_VAR}=${String(plan.seat)} pnpm dev:admin`,
    "",
  ];
}

/** @param {string} message */
function log(message) {
  process.stdout.write(`[dev-admin-reset] ${message}\n`);
}

export function main({ argv = process.argv.slice(2) } = {}) {
  const plan = planReset({ argv });
  if (plan.dryRun) {
    process.stdout.write(dryRunLines(plan).join("\n") + "\n");
    return;
  }
  log(`removing project ${plan.project} with ${plan.volumes.join(", ")} ...`);
  runProcess(DOCKER, downArgs(plan), composeEnvironment(plan));
  log(`bringing project ${plan.project} back up on port ${plan.dbPort} ...`);
  runProcess(DOCKER, upArgs(plan), composeEnvironment(plan));
  process.stdout.write(doneLines(plan).join("\n") + "\n");
}

/**
 * @param {unknown} error
 * @returns {string}
 */
function describe(error) {
  if (error instanceof UsageError || error instanceof CommandFailed) return error.message;
  if (error instanceof Error) return error.stack ?? error.message;
  return String(error);
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error) {
    process.exitCode = error instanceof CommandFailed ? error.status : 1;
    process.stderr.write(`${describe(error)}\n`);
  }
}
