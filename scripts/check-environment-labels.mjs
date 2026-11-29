#!/usr/bin/env node
// @ts-check
/**
 * An environment reaches a reader through `environmentLabel()` or it reaches them raw: `prod` shows as Production, every other name as configured.
 * Only `t()` and `tPlural()` arguments are judged, which leaves a request payload, a row mapping and a `data-environment` attribute out of scope by
 * construction rather than by a list: none of them is a message argument, and each carries the wire name on purpose.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { argv } from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

import ts from "typescript";

import { trackedFilesUnder } from "./tracked-files.mjs";

const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));

export const CATALOG = "apps/admin/lib/i18n/en.ts";

export const LABEL_HELPER = "environmentLabel";

/** The admin's own screens, server routes and shared modules: everything that renders a message. */
export const SCAN_DIRS = ["apps/admin/components", "apps/admin/app", "apps/admin/lib"];

/** A narrowed scan is a red rather than a vacuous green. */
export const MINIMUM_SCANNED = 300;

/** The two placeholder names the catalog fills with an environment. */
export const PLACEHOLDERS = ["environment", "environments"];

/** The argument index holding the parameter object, per message function. */
const PARAMETER_INDEX = { t: 1, tPlural: 3 };

/**
 * A call this scan cannot read fails closed. An entry is `<file>:<key>`, claims that site
 * renders a labelled name through a shape the syntax tree does not show, and carries its
 * reason.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const ALLOWED = {};

/**
 * @param {string} path
 * @param {string} text
 * @returns {ts.SourceFile}
 */
function parse(path, text) {
  const kind = path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, kind);
}

/**
 * @param {string} path
 * @returns {boolean}
 */
export function isTestFile(path) {
  return /\.(?:test|pw|e2e)\.tsx?$/.test(path) || /(^|\/)e2e\//.test(path);
}

/**
 * Which environment placeholders each message carries. Values are read as source text, so a
 * value the formatter split across lines is still one template.
 *
 * @param {string} catalogText
 * @returns {Map<string, string[]>}
 */
export function environmentMessages(catalogText) {
  const source = parse(CATALOG, catalogText);
  /** @type {Map<string, string[]>} */
  const messages = new Map();
  const visit = (/** @type {ts.Node} */ node) => {
    if (ts.isPropertyAssignment(node) && ts.isStringLiteral(node.name)) {
      const text = node.initializer.getText(source);
      const carried = PLACEHOLDERS.filter((name) => text.includes(`{${name}}`));
      if (carried.length > 0) messages.set(node.name.text, carried);
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(source, visit);
  return messages;
}

/**
 * The helper may be applied directly, handed to `map`, or wrapped in a list formatter, so the
 * question is whether it appears anywhere in the argument rather than how it was applied.
 *
 * @param {ts.Node} node
 * @returns {boolean}
 */
export function isLabelled(node) {
  if (ts.isIdentifier(node)) return node.text === LABEL_HELPER;
  let found = false;
  const visit = (/** @type {ts.Node} */ child) => {
    if (ts.isIdentifier(child) && child.text === LABEL_HELPER) found = true;
    if (!found) ts.forEachChild(child, visit);
  };
  visit(node);
  return found;
}

/**
 * @param {ts.PropertyName} name
 * @returns {string | undefined}
 */
function propertyName(name) {
  return ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : undefined;
}

/**
 * @param {ts.ObjectLiteralExpression} parameters
 * @returns {{ placeholders: Map<string, ts.ObjectLiteralElementLike>; spread: boolean }}
 */
function parameterShape(parameters) {
  /** @type {Map<string, ts.ObjectLiteralElementLike>} */
  const placeholders = new Map();
  let spread = false;
  for (const property of parameters.properties) {
    if (ts.isSpreadAssignment(property)) {
      spread = true;
      continue;
    }
    const name = property.name === undefined ? undefined : propertyName(property.name);
    if (name !== undefined && PLACEHOLDERS.includes(name)) placeholders.set(name, property);
  }
  return { placeholders, spread };
}

/**
 * @typedef {{ file: string; line: number; key: string; placeholder: string; why: string; shape: string }} Finding
 */

/**
 * Two directions, because either one shows a reader a raw name: a parameter that does not
 * pass through the helper, and a placeholder no parameter fills.
 *
 * @param {string} file
 * @param {string} text
 * @param {ReadonlyMap<string, string[]>} messages
 * @returns {Finding[]}
 */
export function findingsIn(file, text, messages) {
  const source = parse(file, text);
  /** @type {Finding[]} */
  const found = [];

  /**
   * @param {ts.Node} node
   * @param {string} key
   * @param {string} placeholder
   * @param {string} why
   */
  const report = (node, key, placeholder, why) => {
    const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
    found.push({
      file,
      line: line + 1,
      key,
      placeholder,
      why,
      shape: node.getText(source).replaceAll(/\s+/g, " ").slice(0, 120),
    });
  };

  /** @param {ts.CallExpression} call */
  const check = (call) => {
    const callee = /** @type {ts.Identifier} */ (call.expression).text;
    const index = PARAMETER_INDEX[/** @type {"t" | "tPlural"} */ (callee)];
    if (index === undefined) return;

    const keyArguments = call.arguments.slice(0, callee === "t" ? 1 : 2);
    const literals = keyArguments
      .filter((argument) => ts.isStringLiteral(argument))
      .map((argument) => argument.text);
    const key = literals.find((candidate) => messages.has(candidate));
    const label = key ?? literals[0] ?? "(key resolved at runtime)";
    const parameters = call.arguments[index];

    if (parameters === undefined || !ts.isObjectLiteralExpression(parameters)) {
      if (key === undefined) return;
      for (const placeholder of messages.get(key) ?? []) {
        report(
          parameters ?? call,
          key,
          placeholder,
          parameters === undefined
            ? "the message takes an environment and this call passes no parameters"
            : "the parameters are not an object literal, so nothing here can be read",
        );
      }
      return;
    }

    const { placeholders, spread } = parameterShape(parameters);
    for (const [placeholder, property] of placeholders) {
      if (!ts.isPropertyAssignment(property)) {
        report(property, label, placeholder, "a shorthand property passes the raw value");
      } else if (!isLabelled(property.initializer)) {
        report(
          property.initializer,
          label,
          placeholder,
          `the value never passes through ${LABEL_HELPER}()`,
        );
      }
    }
    if (key === undefined) return;
    for (const placeholder of messages.get(key) ?? []) {
      if (placeholders.has(placeholder)) continue;
      report(
        parameters,
        key,
        placeholder,
        spread
          ? "a spread hides what fills the placeholder"
          : "no parameter fills the placeholder, so the reader sees it unreplaced",
      );
    }
  };

  const visit = (/** @type {ts.Node} */ node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) check(node);
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(source, visit);
  return found.filter((finding) => !Object.hasOwn(ALLOWED, `${finding.file}:${finding.key}`));
}

/** @returns {string[]} */
export function scanned() {
  const files = [];
  for (const directory of SCAN_DIRS) {
    for (const path of trackedFilesUnder(join(REPO_ROOT, directory), { match: /\.tsx?$/ })) {
      const full = `${directory}/${path}`;
      if (!isTestFile(full)) files.push(full);
    }
  }
  return files.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * @param {{ root?: string; files?: readonly string[] }} [options]
 * @returns {{ findings: Finding[]; messages: Map<string, string[]> }}
 */
export function checkEnvironmentLabels({ root = REPO_ROOT, files = scanned() } = {}) {
  const messages = environmentMessages(readFileSync(join(root, CATALOG), "utf8"));
  /** @type {Finding[]} */
  const findings = [];
  for (const file of files) {
    findings.push(...findingsIn(file, readFileSync(join(root, file), "utf8"), messages));
  }
  return { findings, messages };
}

/** @returns {number} */
export function main() {
  const files = scanned();
  const { findings, messages } = checkEnvironmentLabels({ files });

  if (messages.size === 0) {
    console.error(
      `check-environment-labels: no key in ${CATALOG} carries an environment placeholder. ` +
        "That is a broken scan, not a clean tree.",
    );
    return 1;
  }
  if (files.length < MINIMUM_SCANNED) {
    console.error(
      `check-environment-labels: scanned only ${String(files.length)} files, under the floor ` +
        `of ${String(MINIMUM_SCANNED)}. Widen SCAN_DIRS or lower the floor deliberately.`,
    );
    return 1;
  }

  if (findings.length === 0) {
    console.log(
      `check-environment-labels: OK - ${String(messages.size)} message(s) take an environment, ` +
        `and every call site across ${String(files.length)} files labels it.`,
    );
    return 0;
  }

  console.error("check-environment-labels: message(s) interpolating an unlabelled environment:\n");
  for (const finding of findings) {
    console.error(`  ${finding.file}:${String(finding.line)}  ${finding.key}`);
    console.error(`    {${finding.placeholder}}: ${finding.why}`);
    console.error(`    ${finding.shape}`);
  }
  console.error(
    [
      "",
      `Production is shown by name, never as \`prod\`: pass the value through ${LABEL_HELPER}()`,
      "from apps/admin/lib/environment.ts, which maps prod to the Production label and leaves",
      "every configured name as it is.",
      "",
      '  t("forms.lifecycle.reopen", { environment: environmentLabel(environment) })',
      "",
      "A request payload, a row mapping and a `data-environment` attribute carry the wire name",
      "on purpose and are not message arguments, so none of them is scanned.",
      "",
      "If a site genuinely labels through a shape this scan cannot read, add `<file>:<key>` to",
      "ALLOWED in this script with the reason. Do not widen the matcher until nothing fails.",
    ].join("\n"),
  );
  return 1;
}

if (argv[1] !== undefined && import.meta.url === pathToFileURL(argv[1]).href) {
  process.exit(main());
}
