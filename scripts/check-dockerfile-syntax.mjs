#!/usr/bin/env node
// @ts-check
/**
 * The `# syntax=` directive admits no variable, no build argument and no fallback, so the frontend it
 * names is resolved from Docker Hub on every build of this repository and of every scaffolded adopter.
 * A floating major tag therefore moves the build under both without a commit, which is why the pin is
 * asserted here rather than left to review (SEC-11).
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { argv } from "node:process";
import { pathToFileURL } from "node:url";

// Node on Windows won't resolve `git` -> `git.exe` via execFile without a shell.
const GIT = process.platform === "win32" ? "git.exe" : "git";

const REPO_ROOT = execFileSync(GIT, ["rev-parse", "--show-toplevel"], {
  encoding: "utf8",
}).trim();

/** The frontend every directive in this repository names. */
export const PINNED_FRONTEND = "docker/dockerfile:1.20";

export const PINNED_DIRECTIVE = `# syntax=${PINNED_FRONTEND}`;

/**
 * Dockerfiles that carry no directive at all, so they build on the daemon's built-in frontend.
 * Listed rather than inferred from shape: adding a directive to one of these gives it a build-time
 * registry fetch it does not have today, and dropping one from a file that has it is the
 * floating-frontend regression this gate exists to catch.
 */
export const WITHOUT_DIRECTIVE = ["docker/seed.Dockerfile"];

const SYNTAX_DIRECTIVE = /^#\s*syntax\s*=/;

/**
 * @param {string} path
 * @returns {boolean}
 */
export function isDockerfile(path) {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return name === "Dockerfile" || name.includes(".Dockerfile");
}

/**
 * A parser directive is only readable in the leading comment block, so a `# syntax=` after the
 * first instruction is an ordinary comment and must not read as a pin.
 *
 * @param {string} text
 * @returns {string | undefined}
 */
export function directiveLine(text) {
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    if (!line.startsWith("#")) return undefined;
    if (SYNTAX_DIRECTIVE.test(line)) return line.trimEnd();
  }
  return undefined;
}

/**
 * @param {readonly { file: string, directive: string | undefined }[]} dockerfiles
 * @returns {{ unpinned: string[], undeclared: string[], stale: string[] }}
 */
export function classify(dockerfiles) {
  /** @type {string[]} */
  const unpinned = [];
  /** @type {string[]} */
  const undeclared = [];
  /** @type {Set<string>} */
  const seen = new Set();
  for (const { file, directive } of dockerfiles) {
    if (directive === undefined) {
      if (WITHOUT_DIRECTIVE.includes(file)) seen.add(file);
      else undeclared.push(file);
      continue;
    }
    if (directive !== PINNED_DIRECTIVE) unpinned.push(`${file}: ${directive}`);
  }
  return { unpinned, undeclared, stale: WITHOUT_DIRECTIVE.filter((file) => !seen.has(file)) };
}

/** @returns {{ file: string, directive: string | undefined }[]} */
function trackedDockerfiles() {
  const out = execFileSync(GIT, ["ls-files", "-z"], { cwd: REPO_ROOT, encoding: "utf8" });
  return out
    .split("\0")
    .filter((file) => file !== "" && isDockerfile(file))
    .map((file) => ({
      file,
      directive: directiveLine(readFileSync(join(REPO_ROOT, file), "utf8")),
    }));
}

/** @returns {number} */
function main() {
  const dockerfiles = trackedDockerfiles();
  if (dockerfiles.length === 0) {
    console.error(
      "check-dockerfile-syntax: no tracked Dockerfile matched, so this gate proved nothing.\n" +
        "Either the images are gone or `isDockerfile` no longer recognizes their names.",
    );
    return 1;
  }

  const { unpinned, undeclared, stale } = classify(dockerfiles);
  if (unpinned.length === 0 && undeclared.length === 0 && stale.length === 0) {
    const pinned = dockerfiles.length - WITHOUT_DIRECTIVE.length;
    console.log(
      `check-dockerfile-syntax: OK - ${String(pinned)} Dockerfile(s) pin ${PINNED_FRONTEND}, ` +
        `${String(WITHOUT_DIRECTIVE.length)} carry no directive by record.`,
    );
    return 0;
  }

  if (unpinned.length > 0) {
    console.error("check-dockerfile-syntax: these name a frontend other than the pin:\n");
    for (const entry of unpinned) console.error(`  ${entry}`);
    console.error(
      [
        "",
        `Every directive reads exactly \`${PINNED_DIRECTIVE}\`. A floating \`docker/dockerfile:1\``,
        "resolves to whatever the latest stable frontend is on the day of the build, in this",
        "repository and in every scaffolded adopter's, and nothing in the tree records the move.",
        "To take a newer frontend, change PINNED_FRONTEND here and every Dockerfile together, and",
        "record the move beside SEC-11 in docs/SECURITY_DESIGN.md.",
        "",
      ].join("\n"),
    );
  }

  if (undeclared.length > 0) {
    console.error("check-dockerfile-syntax: these carry no `# syntax=` directive:\n");
    for (const file of undeclared) console.error(`  ${file}`);
    console.error(
      [
        "",
        `Add \`${PINNED_DIRECTIVE}\` as the first line, or, if this image is meant to build on the`,
        "daemon's built-in frontend, add it to WITHOUT_DIRECTIVE here with the reason.",
        "",
      ].join("\n"),
    );
  }

  if (stale.length > 0) {
    console.error("check-dockerfile-syntax: WITHOUT_DIRECTIVE names files that do not match it:\n");
    for (const file of stale) console.error(`  ${file}`);
    console.error(
      [
        "",
        "Each entry records a Dockerfile that carries no directive. One that now has a directive,",
        "or no longer exists, must leave the list, or the next file to lose its pin inherits an",
        "exemption written for another.",
        "",
      ].join("\n"),
    );
  }

  return 1;
}

if (argv[1] !== undefined && import.meta.url === pathToFileURL(argv[1]).href) {
  process.exit(main());
}
