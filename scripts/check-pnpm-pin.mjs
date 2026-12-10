#!/usr/bin/env node
// @ts-check
/**
 * Fails when the pnpm on PATH is not the exact `packageManager` pin. A mismatched pnpm
 * downloads and runs the pin (`pmOnFail: download`), so a plain `pnpm --version` always
 * agrees; switching is turned off here to read the installed binary itself.
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { argv, env, platform } from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

const PACKAGE_JSON = fileURLToPath(new URL("../package.json", import.meta.url));

const PIN = /^pnpm@(\d+\.\d+\.\d+)(?:\+[\w.-]+)?$/;

/**
 * @param {string} packageJsonText
 * @returns {string}
 */
export function pinnedVersion(packageJsonText) {
  /** @type {{ packageManager?: unknown }} */
  const manifest = JSON.parse(packageJsonText);
  const field = manifest.packageManager;
  const match = typeof field === "string" ? PIN.exec(field) : null;
  if (match?.[1] === undefined) {
    throw new Error(
      `package.json "packageManager" must be an exact pnpm@<major>.<minor>.<patch> pin, got ${JSON.stringify(field)}`,
    );
  }
  return match[1];
}

/**
 * @param {string} pin
 * @param {string} installed raw `pnpm --version` output
 * @returns {string | null} the failure, or null when they agree
 */
export function mismatch(pin, installed) {
  const version = installed.trim();
  if (version === pin) return null;
  return `installed pnpm is ${version || "(no output)"}, but package.json pins pnpm@${pin}. Install it with: npm install --global pnpm@${pin}`;
}

/** @returns {number} */
function main() {
  const pin = pinnedVersion(readFileSync(PACKAGE_JSON, "utf8"));
  const installed = execFileSync("pnpm", ["--version"], {
    encoding: "utf8",
    // pnpm 11 and later read pmOnFail; pnpm 10 still reads managePackageManagerVersions.
    env: {
      ...env,
      pnpm_config_pm_on_fail: "ignore",
      npm_config_manage_package_manager_versions: "false",
    },
    shell: platform === "win32",
  });
  const failure = mismatch(pin, installed);
  if (failure !== null) {
    console.error(`check-pnpm-pin: ${failure}`);
    return 1;
  }
  console.log(`check-pnpm-pin: OK - pnpm ${pin} matches packageManager.`);
  return 0;
}

if (argv[1] !== undefined && import.meta.url === pathToFileURL(argv[1]).href) {
  process.exit(main());
}
