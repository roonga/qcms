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

/**
 * Messages that interpolate an environment under another parameter name. The catalog cannot
 * say which of its placeholders hold one, so a message outside this map and outside
 * {@link PLACEHOLDERS} is not judged.
 *
 * @type {Readonly<Record<string, readonly string[]>>}
 */
export const NAMED_PLACEHOLDERS = {
  "environment.switched": ["shown", "current"],
};

/** The argument index holding the parameter object, per message function. */
const PARAMETER_INDEX = { t: 1, tPlural: 3 };

/** Hops followed from a parameter argument to the object literals behind it. */
const RESOLVE_DEPTH = 6;

/**
 * A call whose parameters this scan cannot read fails closed. An entry is
 * `<file>:<the call, whitespace collapsed>`, claims that call passes no environment or
 * passes a labelled one, and carries its reason.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const ALLOWED = {
  "apps/admin/components/agent/action-card.tsx:t(chip.key, chip.params)":
    "plan-state.ts builds every chip, and its parameters are step, count and ran only",
  "apps/admin/components/agent/action-card.tsx:t(live.key, live.params)":
    "plan-state.ts builds every live line, and its parameters are step, count and ran only",
  "apps/admin/components/agent/card-dialog.tsx:t(chip.key, chip.params)":
    "plan-state.ts builds every chip, and its parameters are step, count and ran only",
  "apps/admin/components/agent/card-dialog.tsx:t(live.key, live.params)":
    "plan-state.ts builds every live line, and its parameters are step, count and ran only",
  "apps/admin/components/agent/card-parts.tsx:t(settled.key, settled.params)":
    "plan-state.ts builds every settled result, and its parameters are step, count and ran only",
};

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
      const named = NAMED_PLACEHOLDERS[node.name.text] ?? [];
      const carried = [...PLACEHOLDERS, ...named].filter((name) => text.includes(`{${name}}`));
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
 * @param {readonly string[]} names
 * @returns {{ placeholders: Map<string, ts.ObjectLiteralElementLike>; spread: boolean }}
 */
function parameterShape(parameters, names) {
  /** @type {Map<string, ts.ObjectLiteralElementLike>} */
  const placeholders = new Map();
  let spread = false;
  for (const property of parameters.properties) {
    if (ts.isSpreadAssignment(property)) {
      spread = true;
      continue;
    }
    const name = property.name === undefined ? undefined : propertyName(property.name);
    if (name !== undefined && names.includes(name)) placeholders.set(name, property);
  }
  return { placeholders, spread };
}

/**
 * Every variable initializer and every returned expression in the file, by name. Name-bound and
 * file-bound rather than scope-resolved, which can only widen what is judged.
 *
 * @param {ts.SourceFile} source
 * @returns {{ initializers: Map<string, ts.Expression[]>; returns: Map<string, ts.Expression[]> }}
 */
export function localBindings(source) {
  /** @type {Map<string, ts.Expression[]>} */
  const initializers = new Map();
  /** @type {Map<string, ts.Expression[]>} */
  const returns = new Map();

  /**
   * @param {Map<string, ts.Expression[]>} into
   * @param {string} name
   * @param {ts.Expression} expression
   */
  const add = (into, name, expression) => {
    const bucket = into.get(name) ?? [];
    bucket.push(expression);
    into.set(name, bucket);
  };

  /**
   * @param {ts.Node} body
   * @param {string} name
   */
  const collectReturns = (body, name) => {
    if (!ts.isBlock(body)) {
      add(returns, name, /** @type {ts.Expression} */ (body));
      return;
    }
    const walk = (/** @type {ts.Node} */ node) => {
      // A nested function's returns are its own, not this one's.
      if (
        ts.isFunctionDeclaration(node) ||
        ts.isFunctionExpression(node) ||
        ts.isArrowFunction(node)
      )
        return;
      if (ts.isReturnStatement(node) && node.expression !== undefined)
        add(returns, name, node.expression);
      ts.forEachChild(node, walk);
    };
    ts.forEachChild(body, walk);
  };

  const visit = (/** @type {ts.Node} */ node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      const initializer = node.initializer;
      if (initializer !== undefined) {
        add(initializers, node.name.text, initializer);
        if (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer)) {
          collectReturns(initializer.body, node.name.text);
        }
      }
    }
    if (ts.isFunctionDeclaration(node) && node.name !== undefined && node.body !== undefined) {
      collectReturns(node.body, node.name.text);
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(source, visit);
  return { initializers, returns };
}

/**
 * @param {ts.Expression} expression
 * @returns {ts.Expression}
 */
function unwrap(expression) {
  if (
    ts.isAsExpression(expression) ||
    ts.isSatisfiesExpression(expression) ||
    ts.isParenthesizedExpression(expression) ||
    ts.isNonNullExpression(expression)
  ) {
    return unwrap(expression.expression);
  }
  return expression;
}

/**
 * The object literals a parameter argument can be. A card's title is built in one function and
 * rendered in another, so the literal that labels the name is never the argument itself.
 *
 * @param {ts.Expression} expression
 * @param {ReturnType<typeof localBindings>} bindings
 * @param {number} [depth]
 * @param {Set<ts.Node>} [seen]
 * @returns {ts.ObjectLiteralExpression[]}
 */
export function resolveParameters(expression, bindings, depth = RESOLVE_DEPTH, seen = new Set()) {
  const node = unwrap(expression);
  if (depth <= 0 || seen.has(node)) return [];
  seen.add(node);

  if (ts.isObjectLiteralExpression(node)) return [node];

  /** @param {readonly ts.Expression[]} candidates */
  const follow = (candidates) =>
    candidates.flatMap((candidate) => resolveParameters(candidate, bindings, depth - 1, seen));

  if (ts.isConditionalExpression(node)) return follow([node.whenTrue, node.whenFalse]);
  if (ts.isIdentifier(node)) {
    return follow([
      ...(bindings.initializers.get(node.text) ?? []),
      ...(bindings.returns.get(node.text) ?? []),
    ]);
  }
  if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
    return follow(bindings.returns.get(node.expression.text) ?? []);
  }
  return [];
}

/**
 * @typedef {{ file: string; line: number; key: string; placeholder: string; why: string; shape: string; call: string }} Finding
 */

/**
 * @param {ts.Node} node
 * @param {ts.SourceFile} source
 * @returns {string}
 */
function collapsed(node, source) {
  return node.getText(source).replaceAll(/\s+/g, " ");
}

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
  const bindings = localBindings(source);
  /** @type {Finding[]} */
  const found = [];

  /** @type {string} */
  let callShape = "";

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
      shape: collapsed(node, source).slice(0, 120),
      call: callShape,
    });
  };

  /** @param {ts.CallExpression} call */
  const check = (call) => {
    const callee = /** @type {ts.Identifier} */ (call.expression).text;
    const index = PARAMETER_INDEX[/** @type {"t" | "tPlural"} */ (callee)];
    if (index === undefined) return;
    callShape = collapsed(call, source);

    const keyArguments = call.arguments.slice(0, callee === "t" ? 1 : 2);
    const literals = keyArguments
      .filter((argument) => ts.isStringLiteral(argument))
      .map((argument) => argument.text);
    const key = literals.find((candidate) => messages.has(candidate));
    const label = key ?? literals[0] ?? "(key resolved at runtime)";
    const parameters = call.arguments[index];
    const carried = key === undefined ? [] : (messages.get(key) ?? []);
    const names = [...new Set([...PLACEHOLDERS, ...carried])];

    if (parameters === undefined) {
      for (const placeholder of carried) {
        report(
          call,
          key ?? label,
          placeholder,
          "the message takes an environment and this call passes no parameters",
        );
      }
      return;
    }

    // One syntactic literal is the whole parameter object; literals reached through a variable
    // or a function may each fill part of it, so only the direct form can show one missing.
    const direct = ts.isObjectLiteralExpression(unwrap(parameters));
    const resolved = resolveParameters(parameters, bindings);

    if (resolved.length === 0) {
      report(
        parameters,
        label,
        carried[0] ?? "environment",
        "no object literal could be followed from these parameters, so nothing here can be read",
      );
      return;
    }

    for (const literal of resolved) {
      const { placeholders, spread } = parameterShape(literal, names);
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
      if (!direct) continue;
      for (const placeholder of carried) {
        if (placeholders.has(placeholder)) continue;
        report(
          literal,
          label,
          placeholder,
          spread
            ? "a spread hides what fills the placeholder"
            : "no parameter fills the placeholder, so the reader sees it unreplaced",
        );
      }
    }
  };

  const visit = (/** @type {ts.Node} */ node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) check(node);
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(source, visit);
  return found.filter((finding) => !Object.hasOwn(ALLOWED, allowanceKey(finding)));
}

/**
 * @param {Pick<Finding, "file" | "call">} finding
 * @returns {string}
 */
export function allowanceKey({ file, call }) {
  return `${file}:${call}`;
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

/**
 * @param {{ root?: string; files?: readonly string[] }} [options]
 * @returns {number}
 */
export function main({ root = REPO_ROOT, files = scanned() } = {}) {
  const { findings, messages } = checkEnvironmentLabels({ root, files });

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
      "If a call passes no environment, or a labelled one through a shape this scan cannot",
      "follow, add its entry to ALLOWED in this script with the reason:",
      "",
      ...findings.map((finding) => `  "${allowanceKey(finding)}": "<why>",`),
      "",
      "Do not widen the matcher until nothing fails.",
    ].join("\n"),
  );
  return 1;
}

if (argv[1] !== undefined && import.meta.url === pathToFileURL(argv[1]).href) {
  process.exit(main());
}
