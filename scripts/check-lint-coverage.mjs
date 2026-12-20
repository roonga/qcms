#!/usr/bin/env node
// @ts-check
/**
 * Two byte-for-byte copy trees are the only source exclusions, and the assistant's prompt
 * text the only Markdown one. Each is named below with its reason and with what covers it.
 */

import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { argv } from "node:process";
import { pathToFileURL } from "node:url";

import { ESLint } from "eslint";
import { getFileInfo } from "prettier";

import { VALUE_FLAGS, WORKSPACE_RUNNER } from "./eslint-workspace.mjs";
import { isGeneratedCopy } from "./generated-copy.mjs";
import { isPromptSource } from "./prompt-sources.mjs";
import { isVendoredSource } from "./vendored-source.mjs";

const SOURCE_GLOBS = ["*.ts", "*.tsx", "*.mts", "*.cts", "*.js", "*.jsx", "*.mjs", "*.cjs"];

/**
 * @param {string[]} args
 * @returns {string}
 */
function git(args) {
  return execFileSync("git", args, { encoding: "utf8", windowsHide: true });
}

/**
 * @param {string} out
 * @returns {string[]}
 */
function splitZ(out) {
  return out.split("\0").filter((entry) => entry !== "");
}

/** @returns {string[]} */
export function trackedSourceFiles() {
  return splitZ(git(["ls-files", "-z", ...SOURCE_GLOBS])).sort((a, b) => (a < b ? -1 : 1));
}

/** @returns {string[]} */
export function trackedMarkdownFiles() {
  return splitZ(git(["ls-files", "-z", "*.md"])).sort((a, b) => (a < b ? -1 : 1));
}

/**
 * Only the byte-for-byte upstream copy may bypass ESLint. Re-exported rather than defined
 * here so every gate reads one prefix and they cannot disagree.
 */
export { isVendoredSource };

/**
 * A separate concept from `isVendoredSource` on purpose: the vendored components are
 * upstream-owned but compiled, while the template tree is a copy of files already linted
 * at the source. Folding them together would tell four other gates to stop scanning.
 */
export { isGeneratedCopy };

/**
 * Markdown read as bytes rather than prose: the prompt text the model is sent, and the
 * copied tree whose originals Prettier already checks.
 *
 * @param {string} file
 * @returns {boolean}
 */
export function isProseMarkdown(file) {
  return !isPromptSource(file) && !isGeneratedCopy(file);
}

export { isPromptSource };

/** @returns {string[]} */
export function trackedManifests() {
  return splitZ(git(["ls-files", "-z", "package.json", "*/package.json", "*/*/package.json"])).sort(
    (a, b) => (a < b ? -1 : 1),
  );
}

/**
 * @param {string | undefined} token
 * @returns {boolean}
 */
function isWorkspaceRunner(token) {
  return token !== undefined && path.posix.basename(token) === WORKSPACE_RUNNER;
}

/**
 * Treat the pinned-cwd ESLint wrapper as an ESLint invocation when collecting targets.
 *
 * @param {string} script
 * @returns {{ tokens: string[]; index: number; pinned: boolean }[]}
 */
function eslintSegments(script) {
  const segments = [];
  for (const segment of script.split(/&&|\|\||;/)) {
    const tokens = segment.trim().split(/\s+/);
    let index = 0;
    if (tokens[index] === "pnpm" && tokens[index + 1] === "exec") index += 2;
    else if (tokens[index] === "npx") index += 1;
    const pinned = tokens[index] === "node" && isWorkspaceRunner(tokens[index + 1]);
    if (pinned) index += 1;
    else if (tokens[index] !== "eslint") continue;
    segments.push({ tokens, index, pinned });
  }
  return segments;
}

/**
 * @param {string} script
 * @returns {string[]}
 */
export function lintTargets(script) {
  const targets = [];
  for (const { tokens, index: start } of eslintSegments(script)) {
    for (let index = start + 1; index < tokens.length; index += 1) {
      const token = tokens[index] ?? "";
      if (token === "") continue;
      if (token.startsWith("-")) {
        if (VALUE_FLAGS.has(token)) index += 1;
        continue;
      }
      targets.push(token);
    }
  }
  return targets;
}

/**
 * A bare `eslint` gives a verdict that depends on where it ran: several sonarjs rules
 * only switch on when a test framework is declared at or above the linted file, and that
 * search stops at `context.cwd`. Run from a package they are silently off.
 *
 * @param {string} script
 * @returns {boolean}
 */
export function hasUnpinnedEslint(script) {
  return eslintSegments(script).some(({ pinned }) => !pinned);
}

/**
 * @param {string[]} manifests
 * @param {string} repoRoot
 * @returns {{ dirs: string[]; files: Set<string>; missing: { manifest: string; target: string }[]; unpinned: string[] }}
 */
export function lintScope(manifests, repoRoot) {
  const dirs = [];
  const files = new Set();
  const missing = [];
  const unpinned = [];

  for (const manifest of manifests) {
    const dirname = path.posix.dirname(manifest);
    const packageDir = dirname === "." ? "" : dirname;

    /** @type {unknown} */
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(path.join(repoRoot, manifest), "utf8"));
    } catch {
      continue;
    }
    const scripts = /** @type {{ scripts?: Record<string, unknown> }} */ (parsed).scripts;
    const script = scripts?.lint;
    if (typeof script !== "string") continue;
    if (hasUnpinnedEslint(script)) unpinned.push(manifest);

    for (const target of lintTargets(script)) {
      const joined = packageDir === "" ? target : `${packageDir}/${target}`;
      const normalized = path.posix.normalize(joined).replace(/\/+$/, "");
      const relative = normalized === "." ? "" : normalized;

      let stat;
      try {
        stat = statSync(path.join(repoRoot, relative === "" ? "." : relative));
      } catch {
        missing.push({ manifest, target });
        continue;
      }
      if (stat.isDirectory()) dirs.push(relative === "" ? "" : `${relative}/`);
      else files.add(relative);
    }
  }

  return { dirs, files, missing, unpinned };
}

/**
 * @param {string[]} source
 * @param {{ dirs: string[]; files: Set<string> }} scope
 * @returns {string[]}
 */
export function uncovered(source, scope) {
  const violations = [];

  for (const file of source) {
    if (scope.files.has(file)) continue;
    if (scope.dirs.some((dir) => file.startsWith(dir))) continue;
    violations.push(file);
  }

  return violations;
}

/**
 * @param {string[]} files
 * @param {string} repoRoot
 * @returns {Promise<string[]>}
 */
export async function uncoveredMarkdown(files, repoRoot) {
  const violations = [];
  for (const file of files.filter((file) => isProseMarkdown(file))) {
    const info = await getFileInfo(path.join(repoRoot, file), {
      ignorePath: path.join(repoRoot, ".prettierignore"),
    });
    if (info.ignored || info.inferredParser !== "markdown") violations.push(file);
  }
  return violations;
}

/** @returns {Promise<number>} */
export async function main() {
  const repoRoot = git(["rev-parse", "--show-toplevel"]).trim();
  const source = trackedSourceFiles();
  const markdown = trackedMarkdownFiles();
  const scope = lintScope(trackedManifests(), repoRoot);

  const eslint = new ESLint({ cwd: repoRoot });
  const ignoredChecks = await Promise.all(
    source.map(async (file) => ({
      file,
      ignored: await eslint.isPathIgnored(path.join(repoRoot, file)),
    })),
  );
  /** @param {{ file: string }} entry */
  const excluded = ({ file }) => isVendoredSource(file) || isGeneratedCopy(file);
  const vendored = ignoredChecks.filter((entry) => entry.ignored && excluded(entry));
  const ignoredViolations = ignoredChecks.filter((entry) => entry.ignored && !excluded(entry));
  const lintableSource = ignoredChecks.filter(({ ignored }) => !ignored).map(({ file }) => file);
  const violations = uncovered(lintableSource, scope);
  const markdownViolations = await uncoveredMarkdown(markdown, repoRoot);
  const prose = markdown.filter((file) => isProseMarkdown(file));

  if (
    scope.missing.length === 0 &&
    scope.unpinned.length === 0 &&
    ignoredViolations.length === 0 &&
    violations.length === 0 &&
    markdownViolations.length === 0
  ) {
    console.log(
      `check-lint-coverage: OK - ${String(lintableSource.length)} source files reached by ESLint; ` +
        `${String(vendored.length)} copied source files explicitly excluded; ` +
        `${String(prose.length)} Markdown files reached by Prettier; ` +
        `${String(markdown.length - prose.length)} prompt sources and copies read as bytes; ` +
        "0 unexplained exemptions.",
    );
    return 0;
  }

  if (scope.missing.length > 0) {
    console.error("check-lint-coverage: lint script(s) naming a path that does not exist:\n");
    for (const entry of scope.missing) {
      console.error(`  ${entry.manifest}  ->  ${entry.target}`);
    }
    console.error(
      "\nA lint target that does not exist is a lint script nobody has re-read. Remove it,\nor fix the path.\n",
    );
  }

  if (scope.unpinned.length > 0) {
    console.error("check-lint-coverage: lint script(s) running ESLint without a pinned cwd:\n");
    for (const manifest of scope.unpinned) console.error(`  ${manifest}`);
    console.error(
      [
        "",
        "ESLint hands every rule `context.cwd`, and 14 eslint-plugin-sonarjs rules only",
        "switch on when a test framework is declared at or above the linted file, a search",
        "that stops there. Run from a package that borrows `vitest` or `@playwright/test`",
        "from the root manifest, all 14 are silently off, so this sweep and the per-package",
        "merge gate reach different verdicts on the same file (issue #899).",
        "",
        "Run ESLint through `scripts/eslint-workspace.mjs` instead:",
        '  "lint": "node ../../scripts/eslint-workspace.mjs src"',
      ].join("\n"),
    );
  }

  if (ignoredViolations.length > 0) {
    console.error("\ncheck-lint-coverage: source file(s) unexpectedly ignored by ESLint:\n");
    for (const { file } of ignoredViolations.slice(0, 50)) console.error(`  ${file}`);
    if (ignoredViolations.length > 50) {
      console.error(`  ... and ${String(ignoredViolations.length - 50)} more`);
    }
  }

  if (violations.length > 0) {
    console.error("check-lint-coverage: tracked source file(s) outside every lint scope:\n");
    for (const file of violations.slice(0, 50)) console.error(`  ${file}`);
    if (violations.length > 50) console.error(`  ... and ${String(violations.length - 50)} more`);
    console.error(
      [
        "",
        "ESLint never opens these, so every check over them reports green without",
        "reading them. Put each one inside an ESLint scope.",
      ].join("\n"),
    );
  }

  if (markdownViolations.length > 0) {
    console.error("\ncheck-lint-coverage: Markdown file(s) excluded from Prettier:\n");
    for (const file of markdownViolations) console.error(`  ${file}`);
  }

  return 1;
}

if (argv[1] !== undefined && import.meta.url === pathToFileURL(argv[1]).href) {
  process.exit(await main());
}
