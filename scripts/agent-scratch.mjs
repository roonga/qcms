#!/usr/bin/env node
// @ts-check
/**
 * Key scratch paths by worktree folder so neither a stale file nor another lane can satisfy a run.
 * Concurrent sessions in one worktree need distinct lane overrides; a name already taken is refused rather than removed.
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { argv, cwd, env } from "node:process";
import { pathToFileURL } from "node:url";

export const DEFAULT_ROOT_NAME = "qcms-agent-scratch";

/**
 * Bounded so a long name cannot push the path past a filesystem limit. The slug is lossy,
 * which is safe only because worktree folder names rarely collide; the same folder name under
 * different parents shares a lane, and `--lane` separates them.
 *
 * @param {string} name
 * @returns {string}
 */
export function laneSlug(name) {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  if (slug === "") throw new Error(`lane name has no usable characters: '${name}'`);
  return slug;
}

/**
 * Keyed on the worktree folder rather than the branch: the folder is fixed when the worktree
 * is created, so a first call cannot see another branch's name, and a renamed or detached
 * branch keeps its directory.
 *
 * @param {string} directory
 * @param {NodeJS.ProcessEnv} environment
 * @returns {string}
 */
export function resolveLane(directory, environment) {
  const override = environment.QCMS_AGENT_LANE?.trim();
  if (override !== undefined && override !== "") return laneSlug(override);

  let top;
  try {
    top = execFileSync("git", ["-C", directory, "rev-parse", "--show-toplevel"], {
      encoding: "utf8",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch (error) {
    // A spawn failure and a refusal from git need different fixes, so they are reported
    // apart: `ENOENT` means git could not be started at all.
    const detail = /** @type {NodeJS.ErrnoException} */ (error);
    if (detail.code === "ENOENT") {
      throw new Error(
        `could not run git: no executable found on PATH. Install git, or set ` +
          `QCMS_AGENT_LANE to name this lane without it.`,
        { cause: error },
      );
    }
    const stderr = String(/** @type {{ stderr?: unknown }} */ (detail).stderr ?? "").trim();
    throw new Error(
      `git could not find the worktree root of ${directory}: ` +
        `${stderr === "" ? (detail.message ?? "no output") : stderr}. ` +
        `Run this from a worktree, or set QCMS_AGENT_LANE.`,
      { cause: error },
    );
  }
  return laneSlug(basename(top));
}

/**
 * @param {NodeJS.ProcessEnv} environment
 * @returns {string}
 */
export function resolveRoot(environment) {
  const configured = environment.QCMS_AGENT_SCRATCH_ROOT?.trim();
  if (configured !== undefined && configured !== "") return resolve(configured);
  return join(tmpdir(), DEFAULT_ROOT_NAME);
}

/**
 * A name already in use is refused, because both ways of resolving it silently are wrong: a
 * stale file read back as this run's output, or a live log destroyed by the second call that
 * asked for its path. `keep` resolves it as it stands, `fresh` replaces it.
 *
 * @param {{ directory: string; environment: NodeJS.ProcessEnv; lane?: string | undefined; name?: string | undefined; printLane?: boolean; keep?: boolean; fresh?: boolean }} options
 * @returns {string}
 */
export function scratchPath({
  directory,
  environment,
  lane,
  name,
  printLane = false,
  keep = false,
  fresh = false,
}) {
  const key = lane === undefined ? resolveLane(directory, environment) : laneSlug(lane);
  if (printLane) return key;

  const laneDirectory = join(resolveRoot(environment), key);
  mkdirSync(laneDirectory, { recursive: true });
  if (name === undefined) return laneDirectory;

  // One path segment only: a separator would reach outside the lane directory.
  if (name === "" || name === "." || name === ".." || /[/\\]/.test(name)) {
    throw new Error(`file name must be a single path segment, got '${name}'`);
  }
  const file = join(laneDirectory, name);
  if (fresh) rmSync(file, { force: true, recursive: true });
  else if (!keep && existsSync(file)) {
    throw new Error(
      `'${name}' already exists in this lane: ${file}. ` +
        `Pass --path to read it, or --fresh to replace it.`,
    );
  }
  return file;
}

/**
 * @param {string[]} args
 * @returns {{ lane?: string; name?: string; printLane: boolean; keep: boolean; fresh: boolean }}
 */
export function parseArgs(args) {
  /** @type {{ lane?: string; name?: string; printLane: boolean; keep: boolean; fresh: boolean }} */
  const parsed = { printLane: false, keep: false, fresh: false };
  const remaining = [...args];
  while (remaining.length > 0) {
    const arg = /** @type {string} */ (remaining.shift());
    if (arg === "--lane") {
      const value = remaining.shift();
      if (value === undefined) throw new Error("--lane requires a value");
      parsed.lane = value;
    } else if (arg === "--print-lane") {
      parsed.printLane = true;
    } else if (arg === "--path") {
      parsed.keep = true;
    } else if (arg === "--fresh") {
      parsed.fresh = true;
    } else if (arg.startsWith("-")) {
      throw new Error(`unknown option: ${arg}`);
    } else if (parsed.name === undefined) {
      parsed.name = arg;
    } else {
      throw new Error(`unexpected argument: ${arg}`);
    }
  }
  if (parsed.keep && parsed.fresh) throw new Error("--path and --fresh ask for opposite things");
  return parsed;
}

/**
 * @param {string[]} args
 * @param {string} directory
 * @param {NodeJS.ProcessEnv} environment
 * @returns {number}
 */
export function main(args, directory, environment) {
  try {
    const { lane, name, printLane, keep, fresh } = parseArgs(args);
    console.log(scratchPath({ directory, environment, lane, name, printLane, keep, fresh }));
    return 0;
  } catch (error) {
    console.error(`agent-scratch: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

if (argv[1] !== undefined && import.meta.url === pathToFileURL(argv[1]).href) {
  process.exit(main(argv.slice(2), cwd(), env));
}
