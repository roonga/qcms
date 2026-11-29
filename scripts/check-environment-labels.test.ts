import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  ALLOWED,
  CATALOG,
  LABEL_HELPER,
  MINIMUM_SCANNED,
  checkEnvironmentLabels,
  environmentMessages,
  findingsIn,
  isTestFile,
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
    expect(whys('t("forms.lifecycle.reopen", params);')).toEqual([
      "the parameters are not an object literal, so nothing here can be read",
    ]);
  });

  it("judges a parameter even when the key is resolved at runtime", () => {
    const findings = findingsIn(
      "apps/admin/components/fixture.tsx",
      "t(step.card.titleKey, { environment: step.environment });",
      messages,
    );
    expect(findings.map((finding) => finding.key)).toEqual(["(key resolved at runtime)"]);
  });

  it("judges tPlural's parameter object, which is its fourth argument", () => {
    expect(
      whys('tPlural("forms.lifecycle.reopen", "forms.history.releasedIn", 2, { environment });'),
    ).toEqual(["a shorthand property passes the raw value"]);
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

  it("needs no allowance, and every allowance names a file in the corpus", () => {
    expect(Object.keys(ALLOWED)).toEqual([]);
    for (const entry of Object.keys(ALLOWED)) {
      expect(scanned()).toContain(entry.slice(0, entry.lastIndexOf(":")));
    }
  });

  it("reads the catalog the admin renders from", () => {
    expect(CATALOG).toBe("apps/admin/lib/i18n/en.ts");
    expect(scanned()).toContain(CATALOG);
  }, 30_000);
});
