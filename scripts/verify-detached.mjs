#!/usr/bin/env node
// @ts-check
/**
 * `pnpm verify` detached, with the slice-and-75 wait of `pnpm verify:browser:wait`, so a lane on a
 * loaded host never hand-rolls a wait inside the harness foreground cap. It holds no seat, so it
 * needs none of the browser runner's port release.
 */

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { argv, cwd, env, exit } from "node:process";
import { pathToFileURL } from "node:url";

import { scratchPath } from "./agent-scratch.mjs";
import {
  DEFAULT_SLICE_SECONDS,
  DEFAULT_TAIL_LINES,
  EXIT_RUNNER_VANISHED,
  EXIT_STILL_RUNNING,
  EXIT_USAGE,
  isAlive,
  readPid,
  readRc,
  tailLines,
  writeAtomic,
} from "./verify-browser-detached.mjs";

export const RUN_FILES = { log: "verify-run.log", pid: "verify-run.pid", rc: "verify-run.rc" };

export const VERIFY_COMMAND = "pnpm verify";

/**
 * The rc is renamed into place, so `readRc` sees either nothing or the whole verdict.
 *
 * @param {{ command: string; log: string; rc: string }} paths
 * @returns {string}
 */
export function runnerScript({ command, log, rc }) {
  const quote = (/** @type {string} */ value) => `'${value.replaceAll("'", "'\\''")}'`;
  return (
    `(${command}) > ${quote(log)} 2>&1; code=$?; ` +
    `printf 'EXIT=%s\\n' "$code" > ${quote(`${rc}.tmp`)} && mv ${quote(`${rc}.tmp`)} ${quote(rc)}`
  );
}

/**
 * @param {{ directory?: string; environment?: NodeJS.ProcessEnv; command?: string; platform?: string; out?: (line: string) => void }} [options]
 * @returns {{ code: number; directory?: string }}
 */
export function startVerify({
  directory = cwd(),
  environment = env,
  command = VERIFY_COMMAND,
  platform = process.platform,
  out = (line) => {
    process.stdout.write(`${line}\n`);
  },
} = {}) {
  if (platform === "win32") {
    out("verify:detached needs a POSIX shell; on native Windows run `pnpm verify` directly.");
    return { code: EXIT_USAGE };
  }
  const laneDirectory = scratchPath({ directory, environment });
  const existing = readPid(join(laneDirectory, RUN_FILES.pid));
  if (
    existing !== undefined &&
    isAlive(existing) &&
    !existsSync(join(laneDirectory, RUN_FILES.rc))
  ) {
    out(`a detached verify is already live in this lane: pid ${String(existing)}`);
    out(`Wait for it with: pnpm verify:wait ${laneDirectory}`);
    return { code: EXIT_USAGE, directory: laneDirectory };
  }
  const paths = {
    log: scratchPath({ directory, environment, name: RUN_FILES.log, fresh: true }),
    pid: scratchPath({ directory, environment, name: RUN_FILES.pid, fresh: true }),
    rc: scratchPath({ directory, environment, name: RUN_FILES.rc, fresh: true }),
  };
  const child = spawn("sh", ["-c", runnerScript({ command, log: paths.log, rc: paths.rc })], {
    cwd: directory,
    detached: true,
    env: environment,
    stdio: "ignore",
  });
  child.unref();
  if (child.pid === undefined) {
    out("verify:detached: the runner did not start");
    return { code: 1, directory: laneDirectory };
  }
  writeAtomic(paths.pid, `${String(child.pid)}\n`);
  out(`[verify:detached] started: ${command}`);
  out(`  pid: ${String(child.pid)}`);
  out(`  log: ${paths.log}`);
  out("Wait for it in bounded slices, re-invoking while it exits 75:");
  out(`  pnpm verify:wait ${laneDirectory}`);
  return { code: 0, directory: laneDirectory };
}

/**
 * @param {{ directory: string; sliceSeconds?: number; pollMs?: number; tail?: number; out?: (line: string) => void }} options
 * @returns {Promise<number>}
 */
export async function waitForVerify({
  directory,
  sliceSeconds = DEFAULT_SLICE_SECONDS,
  pollMs = 2_000,
  tail = DEFAULT_TAIL_LINES,
  out = (line) => {
    process.stdout.write(`${line}\n`);
  },
}) {
  const paths = {
    log: join(directory, RUN_FILES.log),
    pid: join(directory, RUN_FILES.pid),
    rc: join(directory, RUN_FILES.rc),
  };
  if (!existsSync(paths.pid) && readRc(paths.rc) === undefined) {
    out(`no detached verify recorded in ${directory}`);
    out("Start one with: pnpm verify:detached");
    return EXIT_USAGE;
  }
  const withTail = (/** @type {string} */ headline) => {
    out(`--- tail of ${paths.log} ---`);
    for (const line of tailLines(paths.log, tail)) out(line);
    out("--- end of tail ---");
    out(headline);
  };
  const deadline = Date.now() + sliceSeconds * 1_000;
  out(`[verify:wait] slice ${String(sliceSeconds)}s`);
  for (;;) {
    const rc = readRc(paths.rc);
    if (rc !== undefined) {
      withTail(`EXIT=${String(rc.code)}`);
      return rc.code;
    }
    const pid = readPid(paths.pid);
    if (pid !== undefined && !isAlive(pid) && readRc(paths.rc) === undefined) {
      withTail("the runner is gone and recorded no rc, so it was killed: not a verdict, re-run.");
      return EXIT_RUNNER_VANISHED;
    }
    if (Date.now() >= deadline) {
      withTail(`slice of ${String(sliceSeconds)}s ended with verify still running; run it again.`);
      return EXIT_STILL_RUNNING;
    }
    await new Promise((resolveSleep) =>
      setTimeout(resolveSleep, Math.min(pollMs, Math.max(0, deadline - Date.now()))),
    );
  }
}

/**
 * @param {string[]} args
 * @returns {Promise<number>}
 */
export async function main(args) {
  const [mode, ...rest] = args;
  if (mode === "start") return startVerify().code;
  if (mode === "wait") {
    let directory;
    let sliceSeconds = DEFAULT_SLICE_SECONDS;
    for (let index = 0; index < rest.length; index += 1) {
      const arg = rest[index] ?? "";
      if (arg === "--slice") {
        sliceSeconds = Number(rest[index + 1]);
        index += 1;
      } else directory ??= arg;
    }
    if (!Number.isInteger(sliceSeconds) || sliceSeconds <= 0) {
      console.error("verify:wait: --slice needs a positive whole number of seconds");
      return EXIT_USAGE;
    }
    return await waitForVerify({
      directory: directory ?? scratchPath({ directory: cwd(), environment: env }),
      sliceSeconds,
    });
  }
  console.error("usage: verify-detached.mjs start | wait [<lane-directory>] [--slice <seconds>]");
  return EXIT_USAGE;
}

if (argv[1] !== undefined && import.meta.url === pathToFileURL(argv[1]).href) {
  exit(await main(argv.slice(2)));
}
