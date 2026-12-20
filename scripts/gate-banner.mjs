#!/usr/bin/env node
// @ts-check
/**
 * One line before a gate and one after it, so a red log says whether the machine or the diff was at
 * fault without anyone timing `docker ps` by hand. A diagnostic only: it adds no retry, moves no
 * timeout, and every probe failure renders as "unknown" rather than reaching the exit code.
 */

import { spawn } from "node:child_process";
import { constants } from "node:os";
import { argv, cwd, env, exit, stdout } from "node:process";
import { pathToFileURL } from "node:url";

import { FORWARDED_SIGNALS, resolveSpawn } from "./next-build.mjs";

/** Wrong usage is the caller's bug, not the gate's verdict. */
export const EXIT_USAGE = 64;

/** The host snapshot, read from source because this runs before `pnpm build`. */
const SNAPSHOT_MODULE = "../packages/db/src/testing/host-snapshot.ts";

/**
 * `<label> -- <command> [args...]`. The separator is required: without it a label that happens to
 * name a binary would be run as the gate.
 *
 * @param {readonly string[]} args
 * @returns {{ label: string, command: string, commandArgs: string[] } | { usage: string }}
 */
export function parseArguments(args) {
  const separator = args.indexOf("--");
  if (separator === -1) return { usage: "no `--` separating the label from the command" };
  const label = args.slice(0, separator).join(" ").trim();
  const [command, ...commandArgs] = args.slice(separator + 1);
  if (label === "") return { usage: "no label before `--`" };
  if (command === undefined) return { usage: "no command after `--`" };
  return { label, command, commandArgs };
}

/** What the banner says when no probe answered at all. */
export const UNKNOWN_HOST = "host: unknown (the snapshot could not be read)";

/**
 * The published snapshot's own line, with its test-output indent dropped. Loaded lazily and
 * swallowed whole: a gate must not fail because its banner could not read `/proc`.
 *
 * @returns {Promise<string>}
 */
export async function hostLine() {
  try {
    const snapshot = await import(SNAPSHOT_MODULE);
    return snapshot.formatHostSnapshot(snapshot.sampleHost()).trimStart();
  } catch {
    return UNKNOWN_HOST;
  }
}

/**
 * @param {number} milliseconds
 * @returns {string}
 */
export function elapsed(milliseconds) {
  const seconds = Math.round(milliseconds / 1000);
  if (seconds < 60) return `${String(seconds)}s`;
  return `${String(Math.floor(seconds / 60))}m${String(seconds % 60).padStart(2, "0")}s`;
}

/**
 * @param {{ label: string, phase: string, detail?: string | undefined }} banner
 * @returns {string}
 */
export function bannerLine({ label, phase, detail }) {
  return detail === undefined ? `gate ${label}: ${phase}` : `gate ${label}: ${phase} (${detail})`;
}

/**
 * @param {string} label
 * @param {string} phase
 * @param {string | undefined} detail
 * @param {(line: string) => void} out
 */
async function banner(label, phase, detail, out) {
  out(bannerLine({ label, phase, detail }));
  out(`  ${await hostLine()}`);
}

/**
 * @param {{ label: string, command: string, commandArgs: string[] }} plan
 * @returns {Promise<{ code: number | null, signal: NodeJS.Signals | null }>}
 */
function run({ command, commandArgs }) {
  return new Promise((settle) => {
    const spawnPlan = resolveSpawn(command, commandArgs, cwd());
    /** @type {import("node:child_process").SpawnOptions} */
    const options = { stdio: "inherit", env, shell: spawnPlan.shell, windowsHide: true };
    const child = spawnPlan.shell
      ? spawn(spawnPlan.command, options)
      : spawn(spawnPlan.command, spawnPlan.args, options);
    for (const signal of FORWARDED_SIGNALS) {
      process.on(signal, () => {
        child.kill(signal);
      });
    }
    child.on("error", () => {
      settle({ code: 127, signal: null });
    });
    child.on("exit", (code, signal) => {
      settle({ code, signal });
    });
  });
}

/**
 * @param {readonly string[]} args
 * @param {(line: string) => void} [out]
 * @returns {Promise<number>}
 */
export async function main(
  args,
  out = (line) => {
    stdout.write(`${line}\n`);
  },
) {
  const parsed = parseArguments(args);
  if ("usage" in parsed) {
    out(`gate-banner: ${parsed.usage}`);
    out("Usage: node scripts/gate-banner.mjs <label> -- <command> [args...]");
    return EXIT_USAGE;
  }

  await banner(parsed.label, "start", undefined, out);
  const started = Date.now();
  const { code, signal } = await run(parsed);
  const verdict = signal === null ? `exit ${String(code ?? 1)}` : `killed by ${signal}`;
  await banner(parsed.label, "finish", `${elapsed(Date.now() - started)}, ${verdict}`, out);
  return signal === null ? (code ?? 1) : 128 + (constants.signals[signal] ?? 0);
}

if (argv[1] !== undefined && import.meta.url === pathToFileURL(argv[1]).href) {
  exit(await main(argv.slice(2)));
}
