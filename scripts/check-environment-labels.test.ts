import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, describe, expect, it, vi } from "vitest";

import {
  ALLOWED,
  CATALOG,
  LABEL_HELPER,
  MINIMUM_SCANNED,
  NAMED_PLACEHOLDERS,
  allowanceKey,
  checkEnvironmentLabels,
  environmentMessages,
  findingsIn,
  isTestFile,
  main,
  scanned,
} from "./check-environment-labels.mjs";

const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));

const CATALOG_FIXTURE = [
  "export const messages = {",
  '  "forms.lifecycle.reopen": "Reopen in {environment}",',
  '  "forms.history.releasedIn": "{environments}",',
  '  "forms.publish.blocked.priorRelease":',
  '    "Not yet: this version has to be live in {environments} first.",',
  '  "forms.title": "{slug}",',
  "} as const;",
].join("\n");

const messages = environmentMessages(CATALOG_FIXTURE);

function whys(source: string, file = "apps/admin/components/fixture.tsx"): string[] {
  return findingsIn(file, source, messages).map((finding) => finding.why);
}

const temporaryDirectories: string[] = [];

afterAll(() => {
  for (const directory of temporaryDirectories) rmSync(directory, { recursive: true, force: true });
});

/** A root holding one catalog, for the guards that must fail rather than pass vacuously. */
function rootWithCatalog(catalog: string): string {
  const root = mkdtempSync(join(tmpdir(), "qcms-env-labels-"));
  temporaryDirectories.push(root);
  mkdirSync(dirname(join(root, CATALOG)), { recursive: true });
  writeFileSync(join(root, CATALOG), catalog, "utf8");
  return root;
}

describe("the messages an environment reaches a reader through", () => {
  it("reads every placeholder a key carries, across a wrapped value", () => {
    expect([...messages.keys()]).toEqual([
      "forms.lifecycle.reopen",
      "forms.history.releasedIn",
      "forms.publish.blocked.priorRelease",
    ]);
    expect(messages.get("forms.publish.blocked.priorRelease")).toEqual(["environments"]);
  });
});

describe("a raw environment in a message", () => {
  it("fails for a bare property value", () => {
    expect(whys('t("forms.lifecycle.reopen", { environment: target.environment });')).toEqual([
      `the value never passes through ${LABEL_HELPER}()`,
    ]);
  });

  it("fails for a shorthand property, which is the same value under a shorter spelling", () => {
    expect(whys('t("forms.lifecycle.reopen", { environment });')).toEqual([
      "a shorthand property passes the raw value",
    ]);
  });

  it("fails for a literal wire name, which is exactly the prod-not-Production defect", () => {
    expect(whys('t("forms.lifecycle.reopen", { environment: "prod" });')).toEqual([
      `the value never passes through ${LABEL_HELPER}()`,
    ]);
  });

  it("fails for a key whose placeholder no parameter fills", () => {
    expect(whys('t("forms.lifecycle.reopen");')).toEqual([
      "the message takes an environment and this call passes no parameters",
    ]);
    expect(whys('t("forms.lifecycle.reopen", { slug });')).toEqual([
      "no parameter fills the placeholder, so the reader sees it unreplaced",
    ]);
  });

  it("fails closed on a shape it cannot read", () => {
    expect(whys('t("forms.lifecycle.reopen", { ...params });')).toEqual([
      "a spread hides what fills the placeholder",
    ]);
  });

  it("fails closed when BOTH the key and the parameters are resolved at runtime", () => {
    // The shape four agent-card titles are rendered through; judging neither side would be a
    // silent hole rather than a pass.
    for (const source of [
      "t(chip.key, chip.params);",
      "t(step.card.titleKey, buildParams());",
      "t(plural.key, somewhere.params);",
    ]) {
      expect(whys(source), source).toEqual([
        "no object literal could be followed from these parameters, so nothing here can be read",
      ]);
    }
  });

  it("judges a parameter even when the key is resolved at runtime", () => {
    const findings = findingsIn(
      "apps/admin/components/fixture.tsx",
      "t(step.card.titleKey, { environment: step.environment });",
      messages,
    );
    expect(findings.map((finding) => finding.key)).toEqual(["(key resolved at runtime)"]);
  });

  it("judges only t: a call of any other name is not a message argument", () => {
    expect(
      whys('tPlural("forms.lifecycle.reopen", "forms.history.releasedIn", 2, { environment });'),
    ).toEqual([]);
    expect(whys('t("forms.lifecycle.reopen", { environment });')).toEqual([
      "a shorthand property passes the raw value",
    ]);
  });

  it("reports the file and line the reader's sentence is built on", () => {
    const findings = findingsIn(
      "apps/admin/components/fixture.tsx",
      ["const a = 1;", "", 't("forms.lifecycle.reopen", { environment: row.environment });'].join(
        "\n",
      ),
      messages,
    );
    expect(findings[0]?.line).toBe(3);
    expect(findings[0]?.file).toBe("apps/admin/components/fixture.tsx");
  });
});

describe("a labelled environment", () => {
  it("passes when the helper is applied directly", () => {
    expect(
      whys(`t("forms.lifecycle.reopen", { environment: ${LABEL_HELPER}(target.environment) });`),
    ).toEqual([]);
  });

  it("passes when the helper is handed to a list, mapped or formatted", () => {
    expect(
      whys(
        `t("forms.history.releasedIn", { environments: names.map(${LABEL_HELPER}).join(", ") });`,
      ),
    ).toEqual([]);
    expect(
      whys(
        `t("forms.publish.blocked.priorRelease", { environments: formatList(targets.map((target) => ${LABEL_HELPER}(target.environment)), locale) });`,
      ),
    ).toEqual([]);
  });

  it("passes a key that takes no environment at all", () => {
    expect(whys('t("forms.title", { slug });')).toEqual([]);
  });
});

describe("a parameter object built away from the call", () => {
  it("follows a local variable", () => {
    expect(
      whys("const params = { environment: step.environment };\nt(step.card.titleKey, params);"),
    ).toEqual([`the value never passes through ${LABEL_HELPER}()`]);
    expect(
      whys(
        `const params = { environment: ${LABEL_HELPER}(step.environment) };\nt(step.card.titleKey, params);`,
      ),
    ).toEqual([]);
  });

  it("follows a local function's return, which is where a card's title is built", () => {
    const source = [
      "function titleParams(step) {",
      "  const params = { environment: step.environment };",
      "  return params;",
      "}",
      "export function stepTitle(step) {",
      "  const built = titleParams(step);",
      "  return t(step.card.titleKey, built);",
      "}",
    ].join("\n");
    expect(whys(source)).toEqual([`the value never passes through ${LABEL_HELPER}()`]);
  });

  it("follows both branches of a conditional", () => {
    const source = [
      `const warm = { environment: ${LABEL_HELPER}(a) };`,
      "const cold = { environment: b };",
      "t(k, ready ? warm : cold);",
    ].join("\n");
    expect(whys(source)).toEqual([`the value never passes through ${LABEL_HELPER}()`]);
  });

  it("does not report a missing placeholder for an indirect object, which may be filled by key", () => {
    // `params[line.name] = ...` is how the cards fill the rest, and the syntax tree cannot
    // see which names that covers.
    const source = [
      `const params = { environment: ${LABEL_HELPER}(a) };`,
      't("forms.publish.blocked.priorRelease", params);',
    ].join("\n");
    expect(whys(source)).toEqual([]);
  });
});

describe("the admin's own dynamic-key card titles", () => {
  const FILE = "apps/admin/lib/agent/card-copy.ts";
  const LABELLED = `{ environment: ${LABEL_HELPER}(step.environment) }`;
  const catalog = environmentMessages(readFileSync(`${REPO_ROOT}${CATALOG}`, "utf8"));
  const source = readFileSync(`${REPO_ROOT}${FILE}`, "utf8");

  it("labels the environment the four card titles interpolate", () => {
    expect(source).toContain(LABELLED);
    expect(findingsIn(FILE, source, catalog)).toEqual([]);
  });

  it("fails when that one labelling is removed", () => {
    const mutated = source.replace(LABELLED, "{ environment: step.environment }");
    expect(mutated).not.toBe(source);
    const findings = findingsIn(FILE, mutated, catalog);
    expect(findings.length).toBeGreaterThan(0);
    expect(findings.map((finding) => finding.why)).toContain(
      `the value never passes through ${LABEL_HELPER}()`,
    );
    // Every site that resolves to it is named by its real call.
    expect(findings.map((finding) => finding.call)).toContain("t(key as MessageKey, params)");
  });
});

describe("the shapes that carry the wire name on purpose", () => {
  it("leaves a request payload alone", () => {
    expect(
      whys(
        "const body = { environment: target.environment, expectedSequence: target.currentSequence };",
      ),
    ).toEqual([]);
  });

  it("leaves a row mapping alone", () => {
    expect(
      whys("const rows = releases.map((release) => ({ environment: release.environment }));"),
    ).toEqual([]);
  });

  it("leaves a data-environment attribute alone", () => {
    expect(whys("const cell = <td data-environment={row.environment} />;")).toEqual([]);
  });
});

describe("the corpus", () => {
  it("scans the admin's own source and no test", () => {
    const files = scanned();
    expect(files.length).toBeGreaterThanOrEqual(MINIMUM_SCANNED);
    expect(files.filter((file) => isTestFile(file))).toEqual([]);
    expect(files).toContain("apps/admin/components/forms/publish-wizard.tsx");
    expect(files).toContain("apps/admin/lib/environment.ts");
  }, 30_000);

  it("names a helper the admin actually exports", () => {
    expect(readFileSync(`${REPO_ROOT}apps/admin/lib/environment.ts`, "utf8")).toContain(
      `export function ${LABEL_HELPER}(`,
    );
  });
});

describe("the repository", () => {
  // Parses 500 files, so the budget is the loaded host's rather than the idle one's.
  it("labels every environment it shows a reader", () => {
    const { findings, messages: carried } = checkEnvironmentLabels();
    expect(findings).toEqual([]);
    expect(carried.size).toBeGreaterThan(50);
  }, 60_000);

  it("carries an allowance only for a call that exists and still cannot be read", () => {
    const corpus = scanned();
    const catalog = environmentMessages(readFileSync(`${REPO_ROOT}${CATALOG}`, "utf8"));
    expect(Object.keys(ALLOWED).length).toBeGreaterThan(0);
    for (const [entry, reason] of Object.entries(ALLOWED)) {
      const file = entry.slice(0, entry.indexOf(":"));
      const call = entry.slice(entry.indexOf(":") + 1);
      expect(corpus, entry).toContain(file);
      expect(reason.length, entry).toBeGreaterThan(20);
      const source = readFileSync(`${REPO_ROOT}${file}`, "utf8");
      expect(source.replaceAll(/\s+/g, " "), entry).toContain(call);
      // Scanned under another path the allowance does not match, so the finding it suppresses
      // is visible: no entry is carrying nothing.
      const unfiltered = findingsIn(`unallowed/${file}`, source, catalog);
      expect(
        unfiltered.map((finding) => allowanceKey({ file, call: finding.call })),
        entry,
      ).toContain(entry);
    }
  }, 30_000);

  it("names in NAMED_PLACEHOLDERS only a key the catalog defines with those placeholders", () => {
    const catalogText = readFileSync(`${REPO_ROOT}${CATALOG}`, "utf8");
    const catalog = environmentMessages(catalogText);
    for (const [key, named] of Object.entries(NAMED_PLACEHOLDERS)) {
      expect(catalogText, key).toContain(`"${key}":`);
      for (const placeholder of named) {
        expect(catalog.get(key), `${key} {${placeholder}}`).toContain(placeholder);
      }
    }
  });

  it("reads the catalog the admin renders from", () => {
    expect(CATALOG).toBe("apps/admin/lib/i18n/en.ts");
    expect(scanned()).toContain(CATALOG);
  }, 30_000);
});

describe("the guards against a vacuous green", () => {
  it("fails when no catalog key carries an environment placeholder", () => {
    const root = rootWithCatalog('export const messages = { "app.title": "QCMS" } as const;');
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(main({ root, files: [] })).toBe(1);
      expect(errors.mock.calls.flat().join("\n")).toContain("carries an environment placeholder");
    } finally {
      errors.mockRestore();
    }
  });

  it("fails when the scan is narrowed below the corpus floor", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(main({ files: ["apps/admin/lib/environment.ts"] })).toBe(1);
      expect(errors.mock.calls.flat().join("\n")).toContain(
        `under the floor of ${String(MINIMUM_SCANNED)}`,
      );
    } finally {
      errors.mockRestore();
    }
  });

  it("passes the real tree", () => {
    const logs = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      expect(main()).toBe(0);
    } finally {
      logs.mockRestore();
    }
  }, 60_000);
});
