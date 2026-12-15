import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  appManifest,
  assertComposeForwardsTwoFactor,
  assertComposeReferences,
  assertFormatterPinMatchesRepository,
  assertImports,
  assertNoEscapingPaths,
  assertReadmeClaims,
  assertReleaseAgeHoldIsStamped,
  rewriteDependencies,
  buildTemplates,
  diffTrees,
  documentedPackages,
  ownerOf,
  isExcludedAppPath,
  outputName,
  publishedVersions,
  renderEnvExample,
  renderSeamInventory,
  REPOSITORY_ROOT,
  SCAFFOLD_VENDOR_DIRECTORY,
  SEAM_DOC,
  seamDocumentProblems,
  stampedPackages,
  templateName,
  transformDockerfile,
  transformPromptSources,
  walk,
} from "./sync-templates.mjs";
import { templateFiles } from "../src/templates.js";

describe("the strip rules", () => {
  it.each([
    "src/app.test.ts",
    "components/kit.test.tsx",
    "src/test-support.ts",
    "vitest.config.ts",
    "vitest.setup.ts",
    "playwright.config.ts",
    "CONTRIBUTING.md",
    "README.md",
    "src/features/forms/README.md",
    "AGENTS.md",
    "CLAUDE.md",
    "app/(shell)/AGENTS.md",
    ".env.example",
    "scripts/seed-fixtures.ts",
    "scripts/fixtures/sample-library-form.json",
    "scripts/fixtures/sample-library.a2ui.json",
    "eval/run.eval.ts",
    "eval/scenarios/S00-smoke.json",
  ])("drops %j", (path) => {
    expect(isExcludedAppPath(path)).toBe(true);
  });

  it.each(["src/app.ts", "components/kit.tsx", "app/globals.css", ".gitignore", "tsconfig.json"])(
    "keeps %j",
    (path) => {
      expect(isExcludedAppPath(path)).toBe(false);
    },
  );
});

describe("the dot-file convention", () => {
  it.each([
    [".gitignore", "_gitignore"],
    ["apps/portal/.gitignore", "apps/portal/_gitignore"],
    ["docker/api.Dockerfile.tmpl", "docker/api.Dockerfile.tmpl"],
  ])("maps %j to %j and back", (output, template) => {
    expect(templateName(output)).toBe(template);
    expect(outputName(template)).toBe(output);
  });
});

describe("transformDockerfile", () => {
  const MANIFESTS =
    "COPY --parents apps/*/package.json packages/*/package.json tooling/*/package.json ./";

  const SOURCE = [
    "COPY package.json ./",
    MANIFESTS,
    "RUN pnpm install --frozen-lockfile",
    "COPY apps ./apps",
    "COPY packages ./packages",
    "# Why scripts has to be here, in prose that explains the line below.",
    "COPY scripts ./scripts",
    "RUN pnpm --filter qcms-api... build",
    'LABEL org.opencontainers.image.title="qcms-api" \\',
    '      org.opencontainers.image.version="${VERSION}" \\',
    '      org.opencontainers.image.source="https://github.com/roonga/qcms"',
  ].join("\n");

  it("drops every COPY line naming a directory the scaffold has not got", () => {
    const result = transformDockerfile(SOURCE, "qcms-api", "api");
    expect(result).not.toContain("COPY packages ./packages");
    expect(result).not.toContain("COPY scripts ./scripts");
    expect(result).toContain("COPY apps ./apps");
  });

  it("keeps the manifest copy, naming only the globs a scaffold has", () => {
    const result = transformDockerfile(SOURCE, "qcms-api", "api");
    expect(result).toContain("COPY --parents apps/*/package.json ./");
    expect(result).not.toContain("packages/*/package.json");
    expect(result).not.toContain("tooling/*/package.json");
    // The install still runs after it, which is the whole point of the ordering.
    expect(result.indexOf("COPY --parents")).toBeLessThan(
      result.indexOf("RUN pnpm install --frozen-lockfile"),
    );
    expect(result.indexOf("RUN pnpm install --frozen-lockfile")).toBeLessThan(
      result.indexOf("COPY apps ./apps"),
    );
  });

  it("copies a vendored tarball in before the install, since a `file:` dependency needs it", () => {
    const result = transformDockerfile(SOURCE, "qcms-api", "api");
    expect(result).toContain(`COPY --parents ${SCAFFOLD_VENDOR_DIRECTORY}*/ ./`);
    expect(result.indexOf(SCAFFOLD_VENDOR_DIRECTORY)).toBeLessThan(
      result.indexOf("RUN pnpm install --frozen-lockfile"),
    );
    // The monorepo vendors none, so its own Dockerfiles must not carry the line.
    expect(SOURCE).not.toContain(SCAFFOLD_VENDOR_DIRECTORY);
  });

  it("takes the comment block that explains a dropped line with it", () => {
    expect(transformDockerfile(SOURCE, "qcms-api", "api")).not.toContain("in prose that explains");
  });

  it("throws when a declared monorepo-only COPY is no longer present", () => {
    // A reworded fragment must fail loudly rather than silently stop filtering.
    const withoutScripts = SOURCE.split("\n")
      .filter((line) => line !== "COPY scripts ./scripts")
      .join("\n");
    expect(() => transformDockerfile(withoutScripts, "qcms-api", "api")).toThrow(
      /no longer copies/,
    );
  });

  it("throws when the manifest copy is gone, which would ship a wrong install layer", () => {
    const withoutManifests = SOURCE.split("\n")
      .filter((line) => line !== MANIFESTS)
      .join("\n");
    expect(() => transformDockerfile(withoutManifests, "qcms-api", "api")).toThrow(
      /0 manifest copies/,
    );
  });

  it("throws when the manifest copy names a workspace glob nobody has classified", () => {
    const withNewGlob = SOURCE.replace(
      MANIFESTS,
      `${MANIFESTS.slice(0, -3)} fixtures/*/package.json ./`,
    );
    expect(() => transformDockerfile(withNewGlob, "qcms-api", "api")).toThrow(
      /fixtures\/\*\/package\.json/,
    );
  });

  it("throws when a COPY names a root directory nobody has classified", () => {
    const withNewDirectory = SOURCE.replace(
      "COPY apps ./apps",
      "COPY apps ./apps\nCOPY fixtures ./fixtures",
    );
    expect(() => transformDockerfile(withNewDirectory, "qcms-api", "api")).toThrow(
      /copies "fixtures"/,
    );
  });

  it("rewrites the workspace-dependency build into a plain one", () => {
    expect(transformDockerfile(SOURCE, "qcms-api", "api")).toContain(
      "RUN pnpm --filter qcms-api build",
    );
  });

  it("stamps the adopter's image title and drops the source label", () => {
    const result = transformDockerfile(SOURCE, "qcms-api", "api");
    expect(result).toContain('org.opencontainers.image.title="{{projectName}}-api"');
    expect(result).not.toContain("github.com/roonga/qcms");
    expect(result).toContain('org.opencontainers.image.version="${VERSION}"');
  });

  it("throws rather than silently doing nothing when the build anchor is gone", () => {
    expect(() => transformDockerfile("FROM node:24", "qcms-api", "api")).toThrow(
      /no longer contains/,
    );
  });

  it("throws rather than silently leaving QCMS's identity when the labels move", () => {
    const withoutLabels = SOURCE.split("\n")
      .filter((line) => !line.includes("org.opencontainers"))
      .join("\n");
    expect(() => transformDockerfile(withoutLabels, "qcms-api", "api")).toThrow(/OCI title/);
  });
});

describe("assertComposeForwardsTwoFactor", () => {
  const PASSTHROUGH = "QCMS_ADMIN_2FA: ${QCMS_ADMIN_2FA:-required}";
  const SOURCE = [
    "services:",
    "  api:",
    "    environment:",
    `      ${PASSTHROUGH}`,
    "  admin:",
    "    environment:",
    `      ${PASSTHROUGH}`,
    "volumes:",
    "  data:",
  ].join("\n");

  it("passes the canonical shape through unchanged", () => {
    expect(assertComposeForwardsTwoFactor(SOURCE)).toBe(SOURCE);
  });

  it("throws when a service that reads the policy stops being given it", () => {
    // The CLI prompts for the policy and writes it to .env. Without the passthrough the
    // adopter's answer reaches nothing, silently.
    const withoutAdmin = SOURCE.replace(
      `  admin:\n    environment:\n      ${PASSTHROUGH}`,
      "  admin:",
    );
    expect(() => assertComposeForwardsTwoFactor(withoutAdmin)).toThrow(/no longer forwards/);
  });

  it("throws on a duplicate, which a YAML reader resolves silently", () => {
    const duplicated = SOURCE.replace(
      `  api:\n    environment:\n      ${PASSTHROUGH}`,
      `  api:\n    environment:\n      ${PASSTHROUGH}\n      ${PASSTHROUGH}`,
    );
    expect(() => assertComposeForwardsTwoFactor(duplicated)).toThrow(/copies of/);
  });
});

describe("renderEnvExample", () => {
  const BASE = { text: "x: ${QCMS_APP_KEY:?set it}\ny: ${QCMS_DB_NAME:-qcms}", alwaysRuns: true };
  const OVERLAY = { text: "z: ${QCMS_ACME_EMAIL:?set it}", alwaysRuns: false };

  it("writes a base-topology mandatory variable uncommented", () => {
    expect(renderEnvExample([BASE])).toMatch(/^QCMS_APP_KEY=$/m);
  });

  it("writes an optional variable commented out", () => {
    expect(renderEnvExample([BASE])).toMatch(/^# QCMS_DB_NAME=$/m);
  });

  it("leaves an overlay's mandatory variable commented, since the overlay is optional", () => {
    const rendered = renderEnvExample([BASE, OVERLAY]);
    expect(rendered).toContain("QCMS_ACME_EMAIL");
    expect(rendered).toMatch(/^# QCMS_ACME_EMAIL=$/m);
  });

  it("marks key material, which is what tells the CLI it may generate a value", () => {
    expect(renderEnvExample([BASE])).toContain("# (required, secret)");
  });

  it("refuses a variable the configuration schema does not document", () => {
    expect(() => renderEnvExample([{ text: "a: ${QCMS_INVENTED:?x}", alwaysRuns: true }])).toThrow(
      /QCMS_INVENTED/,
    );
  });

  it("keeps the portal's documentation of a portal variable the admin also reads", () => {
    const rendered = renderEnvExample([
      { text: "a: ${QCMS_APP_KEY:?x}\nb: ${QCMS_PORTAL_ENVIRONMENTS:-}", alwaysRuns: true },
    ]);
    const block = rendered.slice(0, rendered.indexOf("# QCMS_PORTAL_ENVIRONMENTS="));
    const comment = block.slice(block.lastIndexOf("\n\n")).replaceAll(/\n# /g, " ");
    expect(comment).toContain("served under /<env>/");
    expect(comment).toContain("Give the admin the portal's value");
    expect(comment.indexOf("served under")).toBeLessThan(comment.indexOf("Give the admin"));
  });

  it("skips the values Compose supplies to itself", () => {
    const rendered = renderEnvExample([
      { text: "a: ${POSTGRES_USER}\nb: ${QCMS_APP_KEY:?x}", alwaysRuns: true },
    ]);
    expect(rendered).not.toContain("POSTGRES_USER");
  });
});

describe("ownerOf", () => {
  it("names the app a prefixed variable belongs to, and none for a shared one", () => {
    expect(ownerOf("QCMS_PORTAL_THEME")).toBe("portal");
    expect(ownerOf("QCMS_ADMIN_2FA")).toBe("admin");
    expect(ownerOf("QCMS_LOCALE")).toBeUndefined();
  });
});

describe("appManifest", () => {
  const versions = publishedVersions();

  it.each(["api", "portal", "admin"] as const)(
    "gives %s registry ranges, not workspace links",
    (app) => {
      const manifest = appManifest(app, versions) as {
        dependencies: Record<string, string>;
        devDependencies: Record<string, string>;
        scripts: Record<string, string>;
      };
      const all = { ...manifest.dependencies, ...manifest.devDependencies };
      expect(Object.values(all)).not.toContain("workspace:*");
      for (const [name, range] of Object.entries(all)) {
        if (name.startsWith("@roonga/qcms-")) expect(range).toMatch(/^\^\d+\.\d+\.\d+$/);
      }
    },
  );

  it("keeps no script that needs this repository's runners", () => {
    for (const app of ["api", "portal", "admin"] as const) {
      const manifest = appManifest(app, versions) as { scripts: Record<string, string> };
      expect(Object.keys(manifest.scripts)).not.toContain("test");
      expect(Object.keys(manifest.scripts)).not.toContain("lint");
    }
  });

  it("drops the harness devDependencies", () => {
    const api = appManifest("api", versions) as { devDependencies: Record<string, string> };
    expect(api.devDependencies).not.toHaveProperty("@testcontainers/postgresql");
    expect(api.devDependencies).not.toHaveProperty("testcontainers");
    expect(api.devDependencies).toHaveProperty("@types/node");
  });
});

describe("assertImports", () => {
  it("refuses a scaffolded file importing a package its app does not declare", () => {
    const tree = new Map(buildTemplates());
    tree.set("common/apps/portal/lib/rogue.ts", 'import { x } from "@roonga/qcms-db";');
    expect(() => assertImports(tree)).toThrow(
      /@roonga\/qcms-db, which apps\/portal does not declare/,
    );
  });

  it("passes on the tree the generator actually produces", () => {
    expect(() => assertImports(buildTemplates())).not.toThrow();
  });
});

describe("the drift gate", () => {
  it("says nothing when the committed tree matches", () => {
    const generated = buildTemplates();
    expect(diffTrees(generated, new Map(generated))).toStrictEqual([]);
  });

  it("reports a template whose canonical source changed", () => {
    const generated = buildTemplates();
    const committed = new Map(generated);
    committed.set("common/apps/api/src/app.ts", "// an edit nobody regenerated");
    expect(diffTrees(generated, committed)).toStrictEqual([
      "drifted:  packages/create-qcms-app/templates/common/apps/api/src/app.ts",
    ]);
  });

  it("reports a template that was never generated", () => {
    const generated = buildTemplates();
    const committed = new Map(generated);
    committed.delete("common/apps/api/src/app.ts");
    expect(diffTrees(generated, committed)).toStrictEqual([
      "missing:  packages/create-qcms-app/templates/common/apps/api/src/app.ts",
    ]);
  });

  it("reports a template left behind after its source was deleted", () => {
    const generated = buildTemplates();
    const committed = new Map(generated);
    committed.set("common/apps/api/src/removed.ts", "// stale");
    expect(diffTrees(generated, committed)).toStrictEqual([
      "stale:    packages/create-qcms-app/templates/common/apps/api/src/removed.ts",
    ]);
  });
});

describe("reading a generated tree (issue #450)", () => {
  // The committed side must be read with a walk that skips nothing, like the CLI's stamping
  // walk. The fixture is a temporary tree because committing one is what the gate catches.
  let root = "";

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "qcms-walk-"));
    for (const relative of [
      "common/apps/api/src/app.ts",
      "common/apps/api/dist/leak.js",
      "common/apps/api/e2e/harness.ts",
      "common/apps/api/coverage/index.html",
      "common/apps/portal/.next/build-manifest.json",
      "common/apps/portal/__snapshots__/x.snap",
      "solo/docker-compose.proxy.yml",
    ]) {
      const absolute = join(root, ...relative.split("/"));
      mkdirSync(join(absolute, ".."), { recursive: true });
      writeFileSync(absolute, "// fixture");
    }
  });

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("sees a file under every directory name the old skip list hid", () => {
    expect(walk("common", root)).toStrictEqual([
      "common/apps/api/coverage/index.html",
      "common/apps/api/dist/leak.js",
      "common/apps/api/e2e/harness.ts",
      "common/apps/api/src/app.ts",
      "common/apps/portal/.next/build-manifest.json",
      "common/apps/portal/__snapshots__/x.snap",
    ]);
  });

  it("reports such a file as stale rather than staying green", () => {
    const committed = new Map(walk("common", root).map((path) => [path, "// fixture"]));
    const generated = new Map([["common/apps/api/src/app.ts", "// fixture"]]);
    expect(diffTrees(generated, committed)).toContain(
      "stale:    packages/create-qcms-app/templates/common/apps/api/dist/leak.js",
    );
  });

  it("agrees with the walk the CLI stamps through, which is the asymmetry that was the bug", () => {
    const stamped = [...templateFiles("solo", root).keys()].sort();
    const scanned = [...walk("common", root), ...walk("solo", root)]
      .map((path) => path.slice(path.indexOf("/") + 1))
      .sort();
    expect(stamped).toStrictEqual(scanned);
  });
});

describe("the guards, proved red rather than merely green (issue #456)", () => {
  const tree = buildTemplates();

  function withFile(path: string, contents: string): Map<string, string> {
    const copy = new Map(tree);
    copy.set(path, contents);
    return copy;
  }

  function edited(path: string, from: string, to: string): Map<string, string> {
    const before = tree.get(path) ?? "";
    expect(before).toContain(from);
    return withFile(path, before.replace(from, to));
  }

  it("catches a Compose file whose build points at a Dockerfile nobody stamps", () => {
    const drifted = edited(
      "common/docker-compose.yml",
      "dockerfile: docker/api.Dockerfile",
      "dockerfile: docker/absent.Dockerfile",
    );
    expect(() => assertComposeReferences(drifted)).toThrow(/docker\/absent\.Dockerfile/);
  });

  it("catches an overlay bind-mounting a host path nobody stamps", () => {
    const drifted = edited(
      "solo/docker-compose.proxy.yml",
      "./docker/Caddyfile:",
      "./docker/Absent:",
    );
    expect(() => assertComposeReferences(drifted)).toThrow(/docker\/Absent/);
  });

  it("catches a README naming a service the Compose file does not define", () => {
    const drifted = edited(
      "solo/README.md.tmpl",
      "docker compose run --rm migrate",
      "docker compose run --rm migrator",
    );
    expect(() => assertReadmeClaims(drifted)).toThrow(/"migrator" service/);
  });

  it("catches a README naming a variable nothing reads", () => {
    const drifted = withFile(
      "solo/README.md.tmpl",
      `${tree.get("solo/README.md.tmpl") ?? ""}\nSet QCMS_INVENTED_KNOB in .env.\n`,
    );
    expect(() => assertReadmeClaims(drifted)).toThrow(/QCMS_INVENTED_KNOB/);
  });

  it("catches a NEW KIND of reach out of the project, not just a new instance", () => {
    const drifted = withFile(
      "common/tsconfig.base.json",
      '{ "compilerOptions": { "paths": { "@roonga/qcms-core": ["../../packages/core/src"] } } }',
    );
    expect(() => assertNoEscapingPaths(drifted)).toThrow(/climbs past the project root/);
  });

  it("catches a reach that lands on the project root but names nothing stamped there", () => {
    const drifted = withFile(
      "common/apps/api/src/app.ts",
      'import { x } from "../../../scripts/clean-dist.mjs";',
    );
    expect(() => assertNoEscapingPaths(drifted)).toThrow(/does not stamp/);
  });

  it("leaves a legitimate reach to the project root alone", () => {
    // `apps/<app>/next.config.ts` resolving `../../` is the workspace root, and a
    // scaffold has one at exactly that depth. A guard that fired here would be turned
    // off within a week.
    expect(() => assertNoEscapingPaths(tree)).not.toThrow();
  });

  it("catches a workspace dependency an adopter could not install", () => {
    expect(() =>
      rewriteDependencies({ "@roonga/qcms-unpublished": "workspace:*" }, {}, false),
    ).toThrow(/@roonga\/qcms-unpublished/);
    expect(
      rewriteDependencies({ hono: "^4.0.0" }, { "@roonga/qcms-core": "^1.0.0" }, false),
    ).toStrictEqual({ hono: "^4.0.0" });
  });
});

describe("the release-age hold the scaffold inherits (SEC-11)", () => {
  const tree = buildTemplates();

  it("is stamped into the scaffolded workspace, with both keys", () => {
    // One key without the other is a policy nothing enforces: pnpm only defaults the
    // strict flag on when the age is explicitly configured. Asserted on the generated
    // file rather than on the static one, because the generated file is what ships.
    const stamped = tree.get("common/pnpm-workspace.yaml") ?? "";
    expect(stamped).toMatch(/^minimumReleaseAge: \d+$/m);
    expect(stamped).toMatch(/^minimumReleaseAgeStrict: true$/m);
    expect(() => assertReleaseAgeHoldIsStamped(tree)).not.toThrow();
  });

  it("catches a scaffold that quietly loses the hold", () => {
    const without = new Map(tree);
    without.set(
      "common/pnpm-workspace.yaml",
      (tree.get("common/pnpm-workspace.yaml") ?? "").replace(/^minimumReleaseAgeStrict:.*$/m, ""),
    );
    expect(() => assertReleaseAgeHoldIsStamped(without)).toThrow(/minimumReleaseAgeStrict/);
  });
});

describe("the prompt generator the scaffold ships (issue #1307)", () => {
  const tree = buildTemplates();

  it("stamps the generator and the one module it imports", () => {
    expect(tree.has("common/scripts/generate-prompts.mjs")).toBe(true);
    expect(tree.get("common/scripts/prompt-sources.mjs") ?? "").toContain(
      "export const PROMPT_SOURCE_DIRS",
    );
  });

  it("wires both scripts into the scaffolded manifest, and verify into the check", () => {
    const manifest = tree.get("common/package.json.tmpl") ?? "";
    expect(manifest).toContain('"prompts:generate": "node scripts/generate-prompts.mjs --write"');
    expect(manifest).toContain('"check:prompts": "node scripts/generate-prompts.mjs --check"');
    expect(manifest).toMatch(/"verify": "[^"]*pnpm check:prompts/);
  });

  it("keeps the prompt Markdown outside the formatter it now ships", () => {
    const ignored = tree.get("common/_prettierignore") ?? "";
    for (const directory of ["system", "tools", "actions", "recipes"]) {
      expect(ignored).toContain(`apps/api/src/features/agent/prompts/${directory}/`);
    }
  });

  it("cuts the half of prompt-sources.mjs that names a directory the scaffold lacks", () => {
    const cut = tree.get("common/scripts/prompt-sources.mjs") ?? "";
    expect(cut).not.toContain("rendered/");
    expect(cut).not.toContain("isPromptSource");
  });

  it("catches a prompt-sources.mjs the cut marker no longer matches", () => {
    expect(() => transformPromptSources("export const PROMPT_SOURCE_DIRS = [];\n")).toThrow(
      /no longer opens its repository-only half/,
    );
  });

  it("catches a scaffolded formatter pin that has drifted from this repository's", () => {
    const drifted = new Map(tree);
    drifted.set(
      "common/package.json.tmpl",
      (tree.get("common/package.json.tmpl") ?? "").replace(
        /"prettier": "[^"]+"/,
        '"prettier": "^1.0.0"',
      ),
    );
    expect(() => assertFormatterPinMatchesRepository(drifted)).toThrow(/prettier/);
    expect(() => assertFormatterPinMatchesRepository(tree)).not.toThrow();
  });
});

describe("the ownership-seam document", () => {
  const tree = buildTemplates();
  const text = readFileSync(join(REPOSITORY_ROOT, SEAM_DOC), "utf8");

  it("names exactly the packages the scaffold stamps", () => {
    expect(stampedPackages(tree)).toEqual(Object.keys(publishedVersions()).sort());
    expect(seamDocumentProblems(tree, text)).toEqual([]);
  });

  it("reports a stamped package with no row and a row for a package not stamped", () => {
    const missing = text.replace(/^\| `@roonga\/qcms-csv`.*\n/m, "");
    expect(documentedPackages(missing)).not.toContain("@roonga/qcms-csv");
    expect(seamDocumentProblems(tree, missing)).toEqual([
      expect.stringContaining("@roonga/qcms-csv is stamped"),
    ]);

    const extra = `${text}\n| \`@roonga/qcms-gone\` | carries | story |\n`;
    expect(seamDocumentProblems(tree, extra)).toEqual([
      expect.stringContaining("row for @roonga/qcms-gone"),
    ]);
  });

  it("commits no generated inventory", () => {
    expect(text).not.toMatch(/BEGIN GENERATED/);
    expect(text).not.toMatch(/files common to both shapes/);
  });

  it("renders the inventory on demand from the stamped tree", () => {
    const inventory = renderSeamInventory(tree);
    const common = [...tree.keys()].filter((path) => path.startsWith("common/")).length;
    expect(inventory).toContain(
      `### Scaffolded paths (${String(common)} files common to both shapes)`,
    );
    expect(inventory).toContain("apps/portal/package.json");
  });
});
