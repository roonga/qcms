#!/usr/bin/env node
// @ts-check
/**
 * Fails when the diff touches a publishable package and no changeset in that diff names it. The
 * publishable set comes from `private` and the changesets `ignore` list. Docs, tests and paths a
 * negated `files` entry keeps out of the tarball are exempt; only committed state is compared.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, matchesGlob } from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_BRANCH = process.env.DEFAULT_BRANCH ?? "main";

const EXEMPT_PATTERNS = [
  /\.md$/i,
  // `testing/` is intentionally absent: it is an exported subpath consumers import.
  /(^|\/)(__tests__|test|tests|e2e)\//,
  /\.(test|spec|e2e|pw)\.[cm]?[jt]sx?$/,
];

/** @param {string[]} args */
function git(args) {
  return execFileSync("git", args, { encoding: "utf8", windowsHide: true }).trim();
}

/** @param {string[]} args */
function tryGit(args) {
  try {
    return git(args);
  } catch {
    return undefined;
  }
}

function resolveBaseRef() {
  for (const ref of [`origin/${DEFAULT_BRANCH}`, DEFAULT_BRANCH]) {
    if (tryGit(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]) !== undefined) {
      return ref;
    }
  }
  return undefined;
}

/**
 * @param {string} yaml
 * @returns {string[]}
 */
export function parseWorkspaceGlobs(yaml) {
  const globs = [];
  let inPackages = false;
  for (const line of yaml.split("\n")) {
    if (/^packages:\s*$/.test(line)) {
      inPackages = true;
      continue;
    }
    if (!inPackages) continue;
    const entry = /^\s+-\s*["']?([^"'\s#]+)["']?\s*$/.exec(line);
    if (entry?.[1] !== undefined) {
      globs.push(entry[1]);
    } else if (line.trim() !== "" && !/^\s/.test(line)) {
      break;
    }
  }
  return globs;
}

/**
 * Refuse unsupported workspace-glob shapes so packages cannot silently fall out of coverage.
 *
 * @param {string} root
 * @param {string[]} globs
 * @returns {string[]}
 */
export function expandGlobs(root, globs) {
  const dirs = [];
  for (const glob of globs) {
    if (!glob.includes("*")) {
      dirs.push(glob);
      continue;
    }
    if (!glob.endsWith("/*") || glob.slice(0, -2).includes("*")) {
      throw new Error(
        `unsupported workspace glob "${glob}" - extend expandGlobs() rather than leaving those packages unguarded.`,
      );
    }
    const parent = glob.slice(0, -2);
    const parentPath = join(root, parent);
    if (!existsSync(parentPath)) continue;
    for (const entry of readdirSync(parentPath).sort()) {
      if (statSync(join(parentPath, entry)).isDirectory()) dirs.push(`${parent}/${entry}`);
    }
  }
  return dirs;
}

/**
 * @param {string} root
 * @returns {string[]}
 */
function readIgnoredPackages(root) {
  const configPath = join(root, ".changeset", "config.json");
  if (!existsSync(configPath)) return [];
  const config = JSON.parse(readFileSync(configPath, "utf8"));
  return Array.isArray(config.ignore) ? config.ignore : [];
}

/**
 * True when a negated `files` entry is the last one matching `relativePath`, so the tarball
 * leaves it out. A path no entry names is not exempt: build inputs such as `tsconfig.build.json`
 * sit outside `files` yet shape what ships.
 *
 * @param {string[]} files
 * @param {string} relativePath
 * @returns {boolean}
 */
export function isExcludedByFilesNegation(files, relativePath) {
  let excluded = false;
  for (const entry of files) {
    const negated = entry.startsWith("!");
    const pattern = (negated ? entry.slice(1) : entry).replace(/^\.\//, "").replace(/\/$/, "");
    if (/[?[\]{}]/.test(pattern)) {
      throw new Error(
        `unsupported "files" entry "${entry}" - extend isExcludedByFilesNegation() rather than guessing what it ships.`,
      );
    }
    if (matchesGlob(relativePath, pattern) || matchesGlob(relativePath, `${pattern}/**`)) {
      excluded = negated;
    }
  }
  return excluded;
}

/**
 * @param {string} [root]
 * @returns {{ name: string, dir: string, files: string[] }[]}
 */
export function findPublishablePackages(root = process.cwd()) {
  const globs = parseWorkspaceGlobs(readFileSync(join(root, "pnpm-workspace.yaml"), "utf8"));
  const ignored = new Set(readIgnoredPackages(root));
  /** @type {{ name: string, dir: string, files: string[] }[]} */
  const packages = [];
  for (const dir of expandGlobs(root, globs)) {
    const manifestPath = join(root, dir, "package.json");
    if (!existsSync(manifestPath)) continue;
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    if (manifest.private === true) continue;
    if (typeof manifest.name !== "string" || ignored.has(manifest.name)) continue;
    const files = Array.isArray(manifest.files) ? manifest.files : [];
    packages.push({ name: manifest.name, dir, files });
  }
  return packages.sort((a, b) => a.name.localeCompare(b.name));
}

/** @param {string} filePath */
export function isExemptPath(filePath) {
  return EXEMPT_PATTERNS.some((pattern) => pattern.test(filePath));
}

/**
 * @param {string} text
 * @returns {string[]}
 */
export function parseChangesetPackages(text) {
  const lines = text.replaceAll("\r\n", "\n").split("\n");
  if (lines[0]?.trim() !== "---") return [];
  const names = [];
  for (const line of lines.slice(1)) {
    if (line.trim() === "---") break;
    const release = /^\s*["']?(@?[^"':\s]+)["']?\s*:\s*(major|minor|patch)\s*$/.exec(line);
    if (release?.[1] !== undefined) names.push(release[1]);
  }
  return names;
}

/**
 * A rename line lists both the old and the new path, and both matter.
 *
 * @param {string} raw
 * @returns {{ status: string, paths: string[] }[]}
 */
/**
 * @typedef {{ status: string, paths: string[] }} Change
 */

/**
 * @param {string} raw
 * @returns {Change[]}
 */
function parseNameStatus(raw) {
  /** @type {Change[]} */
  const changes = [];
  for (const line of raw.split("\n")) {
    if (line.trim() === "") continue;
    const parts = line.split("\t");
    changes.push({ status: parts[0] ?? "", paths: parts.slice(1) });
  }
  return changes;
}

/**
 * @param {Change[]} changes
 * @param {{ name: string, dir: string, files: string[] }[]} packages
 */
function packagesNeedingAChangeset(changes, packages) {
  /** @type {Map<string, string[]>} */
  const needed = new Map();
  for (const change of changes) {
    for (const filePath of change.paths) {
      if (isExemptPath(filePath)) continue;
      const owner = packages.find((pkg) => filePath.startsWith(`${pkg.dir}/`));
      if (owner === undefined) continue;
      if (isExcludedByFilesNegation(owner.files, filePath.slice(owner.dir.length + 1))) continue;
      const files = needed.get(owner.name) ?? [];
      files.push(filePath);
      needed.set(owner.name, files);
    }
  }
  return needed;
}

/**
 * A release diff consumes changesets, so requiring one would fail the single pull request
 * whose whole job is to spend them. No ordinary change deletes a changeset file.
 *
 * @param {Change[]} changes
 */
function isReleaseDiff(changes) {
  return changes.some(
    (change) =>
      change.status.startsWith("D") && /^\.changeset\/.+\.md$/.test(change.paths[0] ?? ""),
  );
}

/**
 * Added or modified in this diff only: a changeset already sitting on the default branch
 * must not satisfy the requirement for a new change.
 *
 * @param {Change[]} changes
 */
function packagesDeclaredInDiff(changes) {
  const declared = new Set();
  for (const change of changes) {
    if (change.status.startsWith("D")) continue;
    const filePath = change.paths.at(-1) ?? "";
    if (!/^\.changeset\/.+\.md$/.test(filePath) || filePath === ".changeset/README.md") continue;
    const content = tryGit(["show", `HEAD:${filePath}`]);
    if (content === undefined) continue;
    for (const name of parseChangesetPackages(content)) declared.add(name);
  }
  return declared;
}

function main() {
  const baseRef = resolveBaseRef();
  if (baseRef === undefined) {
    console.warn(
      `check-changeset: no "${DEFAULT_BRANCH}" ref found; skipping (nothing to diff against).`,
    );
    return;
  }

  const mergeBase = tryGit(["merge-base", baseRef, "HEAD"]) ?? baseRef;
  const changes = parseNameStatus(git(["diff", "--name-status", "-M", mergeBase, "HEAD"]));
  if (isReleaseDiff(changes)) {
    console.log("check-changeset: OK - release diff (changesets consumed), nothing to require.");
    return;
  }
  const packages = findPublishablePackages();
  const needed = packagesNeedingAChangeset(changes, packages);
  const declared = packagesDeclaredInDiff(changes);
  const missing = [...needed.keys()].filter((name) => !declared.has(name)).sort();

  if (missing.length > 0) {
    console.error(
      "check-changeset: publishable package(s) changed with no changeset naming them:\n",
    );
    for (const name of missing) {
      const files = needed.get(name) ?? [];
      console.error(`  ${name}`);
      for (const file of files.slice(0, 5)) console.error(`    ${file}`);
      if (files.length > 5) console.error(`    ... and ${files.length - 5} more`);
    }
    console.error(
      `\nRun \`pnpm changeset\` and commit the generated .changeset/*.md file (vs ${baseRef}).`,
    );
    console.error(
      "Docs-only (*.md), app-only, and test-only changes are exempt - see scripts/check-changeset.mjs.",
    );
    process.exit(1);
  }

  const summary =
    needed.size === 0
      ? "no publishable package changed"
      : `changeset present for ${[...needed.keys()].sort().join(", ")}`;
  console.log(`check-changeset: OK - ${summary} (vs ${baseRef}).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
