import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { IMAGES } from "./build-images.mjs";
import {
  ACCEPTED_IDS,
  assertScanIsAnswerable,
  atOrAbove,
  escapeCell,
  isAccepted,
  EXIT_BLOCKED,
  EXIT_OK,
  MAX_CELL_LENGTH,
  RECORDED_RISK_IDS,
  findings,
  main,
  mergeFindings,
  parseArgv,
  purlEcosystems,
  renderReport,
  reportDigest,
  severityCounts,
  severityRank,
  spdxDocument,
  summarizeImage,
} from "./image-scan.mjs";

/** Spelled out, because the formatter rewrites a `\u` escape in a literal into the character. */
function codePoints(...codes: readonly number[]): string {
  return String.fromCodePoint(...codes);
}

const temporary: string[] = [];

afterAll(() => {
  for (const directory of temporary) rmSync(directory, { recursive: true, force: true });
});

function scratch(): string {
  const root = mkdtempSync(join(tmpdir(), "qcms-image-scan-"));
  temporary.push(root);
  return root;
}

function spdxPackage(purl: string, name: string, version: string) {
  return {
    name,
    versionInfo: version,
    externalRefs: [
      {
        referenceCategory: "SECURITY",
        referenceType: "cpe23Type",
        referenceLocator: `cpe:2.3:a:${name}:${name}:${version}:*:*:*:*:*:*:*`,
      },
      { referenceCategory: "PACKAGE-MANAGER", referenceType: "purl", referenceLocator: purl },
    ],
  };
}

const SBOM = {
  spdxVersion: "SPDX-2.3",
  name: "sbom",
  packages: [
    spdxPackage("pkg:npm/%40roonga/qcms-core@1.0.0", "@roonga/qcms-core", "1.0.0"),
    spdxPackage("pkg:npm/brace-expansion@5.0.7", "brace-expansion", "5.0.7"),
    spdxPackage(
      "pkg:deb/debian/perl-base@5.40.1-6+deb13u1?arch=amd64&distro=debian-13.8",
      "perl-base",
      "5.40.1-6+deb13u1",
    ),
    // No purl at all: an SPDX file entry, which must not be counted as a package.
    { name: "a-file", versionInfo: "", externalRefs: [] },
  ],
};

const STATEMENT = { _type: "https://in-toto.io/Statement/v0.1", predicate: SBOM };

function match(
  id: string,
  severity: string,
  type: string,
  name: string,
  version: string,
  fix: { state: string; versions: string[] },
) {
  return {
    vulnerability: { id, severity, fix },
    artifact: { type, name, version },
  };
}

/**
 * The `db.status` nesting is the part that matters: flattening it so `built` sits at the
 * top of `db` would satisfy a presence check and say nothing about a real report.
 */
const REPORT = {
  matches: [
    match("CVE-2026-151128", "Critical", "deb", "perl-base", "5.40.1-6+deb13u1", {
      state: "wont-fix",
      versions: [],
    }),
    match("GHSA-rgw5-rvv9-x895", "High", "npm", "brace-expansion", "5.0.7", {
      state: "fixed",
      versions: ["5.0.9"],
    }),
    match("GHSA-0000-medium", "Medium", "npm", "brace-expansion", "5.0.7", {
      state: "fixed",
      versions: ["5.0.9"],
    }),
  ],
  distro: { name: "debian", version: "13.8", idLike: [] },
  descriptor: {
    name: "grype",
    version: "0.119.0",
    db: {
      status: {
        schemaVersion: "v6.1.9",
        built: "2026-09-18T06:30:15Z",
        path: "<cache-dir>/grype/db/6/vulnerability.db",
        valid: true,
      },
      providers: { debian: { captured: "2026-09-18T00:31:49Z", input: "xxh64:de3468208f484970" } },
    },
  },
};

const FLOORS = { failOn: "critical", notifyOn: "high", failOnUnfixed: false };

describe("severity ladder", () => {
  it("ranks case-insensitively, lowest rung first", () => {
    expect(severityRank("Critical")).toBeGreaterThan(severityRank("high"));
    expect(severityRank("unknown")).toBe(0);
  });

  it("refuses a severity it does not know rather than sorting it below every floor", () => {
    expect(() => severityRank("Catastrophic")).toThrow(/unknown severity/);
  });
});

describe("reading the SBOM", () => {
  it("unwraps the in-toto statement and passes a bare document through", () => {
    expect(spdxDocument(STATEMENT)).toBe(SBOM);
    expect(spdxDocument(SBOM)).toBe(SBOM);
  });

  it("counts packages by purl ecosystem and ignores an entry with no purl", () => {
    expect(purlEcosystems(STATEMENT)).toEqual({ npm: 2, deb: 1 });
  });
});

describe("what a floor selects", () => {
  it("counts every severity, including the rungs nothing reached", () => {
    expect(severityCounts(findings(REPORT))).toEqual({
      unknown: 0,
      negligible: 0,
      low: 0,
      medium: 1,
      high: 1,
      critical: 1,
    });
  });

  it("leaves a critical with no available fix out of the blocking set by default", () => {
    expect(atOrAbove(findings(REPORT), "critical", false)).toEqual([]);
  });

  it("includes it when the run is asked to fail on findings with no fix", () => {
    expect(atOrAbove(findings(REPORT), "critical", true).map((finding) => finding.id)).toEqual([
      "CVE-2026-151128",
    ]);
  });

  it("selects at or above the floor, not only at it", () => {
    const ids = atOrAbove(findings(REPORT), "medium", true).map((finding) => finding.id);
    expect(ids).toEqual(["CVE-2026-151128", "GHSA-rgw5-rvv9-x895", "GHSA-0000-medium"]);
  });
});

describe("refusing a scan that cannot answer the question", () => {
  const image = "qcms-api";

  it("accepts the matching pair", () => {
    expect(() =>
      assertScanIsAnswerable({ image, document: STATEMENT, report: REPORT }),
    ).not.toThrow();
  });

  it("refuses an SBOM with no purls at all", () => {
    expect(() =>
      assertScanIsAnswerable({
        image,
        document: { packages: [{ name: "a-file", externalRefs: [] }] },
        report: REPORT,
      }),
    ).toThrow(/no packages with a purl/);
  });

  it("refuses a report produced without a vulnerability database", () => {
    expect(() =>
      assertScanIsAnswerable({
        image,
        document: STATEMENT,
        report: { ...REPORT, descriptor: { name: "grype" } },
      }),
    ).toThrow(/no vulnerability database build date/);
  });

  it("refuses a database the scanner itself reports as invalid", () => {
    const invalid = {
      ...REPORT,
      descriptor: {
        ...REPORT.descriptor,
        db: { ...REPORT.descriptor.db, status: { ...REPORT.descriptor.db.status, valid: false } },
      },
    };
    expect(() => assertScanIsAnswerable({ image, document: STATEMENT, report: invalid })).toThrow(
      /reports as invalid/,
    );
  });

  it("refuses an npm-only report over an SBOM that carries deb packages", () => {
    expect(() =>
      assertScanIsAnswerable({ image, document: STATEMENT, report: { ...REPORT, distro: null } }),
    ).toThrow(/names no distro/);
  });
});

describe("the two axes are decoupled", () => {
  const summary = summarizeImage(
    { image: "qcms-api", document: STATEMENT, report: REPORT },
    FLOORS,
  );

  it("keeps the published-fix filter on blocking and not on reporting", () => {
    expect(summary.blocking).toEqual([]);
    expect(summary.reportedFixable.map((finding) => finding.id)).toEqual(["GHSA-rgw5-rvv9-x895"]);
    expect(summary.reportedUnfixed.map((finding) => finding.id)).toEqual(["CVE-2026-151128"]);
  });

  it("NAMES an unfixed critical by id in the rendered report", () => {
    const markdown = renderReport([summary], FLOORS);
    expect(markdown).toContain("CVE-2026-151128");
    expect(markdown).toContain("no fix in this distribution");
    expect(markdown).toMatch(/ACCEPTED per id[\s\S]*?CVE-2026-151128[\s\S]*?wont-fix/);
    expect(markdown).toMatch(/### Blocking:[\s\S]*?None\./);
  });

  it("puts an accepted id under the ledger and an unaccepted one under its own heading", () => {
    const markdown = renderReport([summary], FLOORS);
    const accepted = markdown.indexOf("ACCEPTED per id");
    const notAccepted = markdown.indexOf("NOT accepted");
    expect(accepted).toBeGreaterThan(-1);
    expect(notAccepted).toBeGreaterThan(accepted);
    // CVE-2026-151128 has a ledger row, so it belongs above the NOT accepted heading.
    expect(markdown.indexOf("CVE-2026-151128", accepted)).toBeLessThan(notAccepted);
    expect(markdown.slice(notAccepted)).toContain("None.");
    expect(markdown).toContain("acceptance ledger in `docs/SECURITY_DESIGN.md` section 9");
    expect(markdown).not.toContain("recorded rather than accepted");
  });

  it("reports an unfixed id with no ledger row as accepted by nobody", () => {
    const unlisted = {
      ...summary,
      reportedUnfixed: summary.reportedUnfixed.map((finding) => ({
        ...finding,
        id: "CVE-2099-00001",
      })),
    };
    const markdown = renderReport([unlisted], FLOORS);
    const notAccepted = markdown.indexOf("NOT accepted");
    expect(markdown.indexOf("CVE-2099-00001")).toBeGreaterThan(notAccepted);
    expect(markdown).toMatch(/ACCEPTED per id[\s\S]*?None\./);
  });

  it("drives the split from the one accepted-id source, so it cannot drift from the ledger", () => {
    expect(ACCEPTED_IDS).toContain("CVE-2026-151128");
    expect(isAccepted("CVE-2026-151128")).toBe(true);
    expect(isAccepted("CVE-2099-00001")).toBe(false);
  });

  it("accepts every recorded-risk id and keeps the two lists disjoint", () => {
    expect(RECORDED_RISK_IDS.length).toBeGreaterThan(0);
    for (const id of RECORDED_RISK_IDS) expect(isAccepted(id)).toBe(true);
    for (const id of RECORDED_RISK_IDS) expect(ACCEPTED_IDS).not.toContain(id);
  });

  it("keeps both lists in step with the section 9 ledger tables", () => {
    const design = readFileSync(new URL("../docs/SECURITY_DESIGN.md", import.meta.url), "utf8");
    const section = design.slice(design.indexOf("\n## 9. "), design.indexOf("\n## 10. "));
    const rowIds = (text: string) =>
      [
        ...text.matchAll(
          /^\| \[`(CVE-[\d-]+)`\]\(https:\/\/security-tracker\.debian\.org\/tracker\/\1\)/gm,
        ),
      ].map((match) => match[1]);
    const open = section
      .split("\n")
      .filter((line) => line.includes("Accepted and open"))
      .flatMap(rowIds);
    expect([...open].sort()).toEqual([...ACCEPTED_IDS].sort());
    const recorded = section.slice(section.indexOf("accepted as recorded risk (Code Owner"));
    expect([...rowIds(recorded)].sort()).toEqual([...RECORDED_RISK_IDS].sort());
  });

  it("summarises the image and keeps every finding in the counts", () => {
    expect(summary.packages).toBe(3);
    expect(summary.distro).toBe("debian 13.8");
    expect(summary.unfixed).toBe(1);
    expect(summary.counts.critical).toBe(1);
  });

  it("renders the fixed version and the triage pointer", () => {
    const markdown = renderReport([summary], FLOORS);
    expect(markdown).toContain("GHSA-rgw5-rvv9-x895");
    expect(markdown).toContain("5.0.9");
    expect(markdown).toContain("Security overrides");
  });

  it("moves an unfixed critical into the blocking section under --fail-on-unfixed", () => {
    const widened = { ...FLOORS, failOnUnfixed: true };
    const markdown = renderReport(
      [summarizeImage({ image: "qcms-api", document: STATEMENT, report: REPORT }, widened)],
      widened,
    );
    expect(markdown).toMatch(/### Blocking:[\s\S]*?CVE-2026-151128/);
    expect(markdown).toMatch(/ACCEPTED per id[\s\S]*?CVE-2026-151128/);
  });
});

describe("merging the three images into one listing", () => {
  const summaries = ["qcms-api", "qcms-portal", "qcms-admin"].map((image) =>
    summarizeImage({ image, document: STATEMENT, report: REPORT }, FLOORS),
  );

  it("collapses the same base-image finding into one row naming every image", () => {
    const rows = mergeFindings(summaries, "reportedUnfixed");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe("CVE-2026-151128");
    expect(rows[0]?.images).toEqual(["qcms-api", "qcms-portal", "qcms-admin"]);
  });

  it("keeps a finding that only one image carries distinct", () => {
    const extra = {
      ...REPORT,
      matches: [
        ...REPORT.matches,
        match("CVE-2026-9999", "High", "npm", "only-here", "1.0.0", {
          state: "wont-fix",
          versions: [],
        }),
      ],
    };
    const mixed = [
      summarizeImage({ image: "qcms-api", document: STATEMENT, report: extra }, FLOORS),
      summarizeImage({ image: "qcms-portal", document: STATEMENT, report: REPORT }, FLOORS),
    ];
    const rows = mergeFindings(mixed, "reportedUnfixed");
    expect(rows.find((row) => row.id === "CVE-2026-9999")?.images).toEqual(["qcms-api"]);
  });
});

describe("the digest that decides whether the weekly issue changes", () => {
  const summaries = [
    summarizeImage({ image: "qcms-api", document: STATEMENT, report: REPORT }, FLOORS),
  ];

  it("is stable for the same finding set", () => {
    expect(reportDigest(summaries)).toBe(reportDigest(summaries));
  });

  it("does not move when the same findings arrive in a different order", () => {
    const reversed = { ...REPORT, matches: [...REPORT.matches].reverse() };
    const after = [
      summarizeImage({ image: "qcms-api", document: STATEMENT, report: reversed }, FLOORS),
    ];
    expect(reportDigest(after)).toBe(reportDigest(summaries));
  });

  it("does not move when the images are listed in a different order", () => {
    const order = ["qcms-api", "qcms-portal", "qcms-admin"].map((image) =>
      summarizeImage({ image, document: STATEMENT, report: REPORT }, FLOORS),
    );
    expect(reportDigest([...order].reverse())).toBe(reportDigest(order));
  });

  it("moves when a finding gains a fix, which is a real change of answer", () => {
    const fixed = {
      ...REPORT,
      matches: REPORT.matches.map((entry) =>
        entry.vulnerability.id === "CVE-2026-151128"
          ? match("CVE-2026-151128", "Critical", "deb", "perl-base", "5.40.1-6+deb13u1", {
              state: "fixed",
              versions: ["5.40.1-6+deb13u2"],
            })
          : entry,
      ),
    };
    const after = [
      summarizeImage({ image: "qcms-api", document: STATEMENT, report: fixed }, FLOORS),
    ];
    expect(reportDigest(after)).not.toBe(reportDigest(summaries));
  });

  it("does not move for a change below the reporting floor", () => {
    const noisier = {
      ...REPORT,
      matches: [
        ...REPORT.matches,
        match("GHSA-0000-low", "Low", "npm", "something", "1.0.0", {
          state: "fixed",
          versions: ["1.0.1"],
        }),
      ],
    };
    const after = [
      summarizeImage({ image: "qcms-api", document: STATEMENT, report: noisier }, FLOORS),
    ];
    expect(reportDigest(after)).toBe(reportDigest(summaries));
  });

  it("moves when one more unfixed critical appears", () => {
    const worse = {
      ...REPORT,
      matches: [
        ...REPORT.matches,
        match("CVE-2026-0002", "Critical", "deb", "perl-base", "5.36.0-7+deb12u3", {
          state: "not-fixed",
          versions: [],
        }),
      ],
    };
    const after = [
      summarizeImage({ image: "qcms-api", document: STATEMENT, report: worse }, FLOORS),
    ];
    expect(reportDigest(after)).not.toBe(reportDigest(summaries));
  });
});

describe("Markdown that ends up in an issue body", () => {
  it("neutralises a pipe, a newline, a heading, a mention and a link", () => {
    expect(escapeCell("a|b")).toBe("`a\\|b`");
    expect(escapeCell("one\ntwo")).toBe("`one two`");
    expect(escapeCell("# heading")).toBe("`# heading`");
    expect(escapeCell("@roonga")).toBe("`@roonga`");
    expect(escapeCell("[x](https://example.invalid)")).toBe("`[x](https://example.invalid)`");
    expect(escapeCell("a`b")).toBe("`a'b`");
    expect(escapeCell("")).toBe("``");
  });

  it("caps a cell so no one row can carry the issue body past its limit", () => {
    const long = escapeCell("x".repeat(5_000));
    expect(long.length).toBeLessThanOrEqual(MAX_CELL_LENGTH + 2);
    expect(long.startsWith("`")).toBe(true);
    expect(long.endsWith("...`")).toBe(true);
    expect(long.match(/`/g)).toHaveLength(2);
  });

  it("replaces a NUL and a bidi override, which a code span does not neutralise", () => {
    expect(escapeCell(`libc${codePoints(0x00)}6`)).toBe("`libc�6`");
    // U+202E right-to-left override, then the U+2066 and U+2069 isolate pair, then U+200F.
    expect(escapeCell(`CVE-2026-${codePoints(0x202e)}1000`)).toBe("`CVE-2026-�1000`");
    expect(escapeCell(`a${codePoints(0x2066)}b${codePoints(0x2069)}c`)).toBe("`a�b�c`");
    expect(escapeCell(`${codePoints(0x200f)}deb`)).toBe("`�deb`");
    // Tab is not one of them: it changes no reading order and ends no row.
    expect(escapeCell("a\tb")).toBe("`a\tb`");
  });

  it("replaces the zero-width and deprecated format characters, which make two ids look alike", () => {
    // U+200B, U+200C, U+200D, U+2060 and U+FEFF are the zero-width ones a reader cannot see.
    const zeroWidth = codePoints(0x200b, 0x200c, 0x200d, 0x2060, 0xfeff);
    expect(escapeCell(`CVE${zeroWidth}-1`)).toBe("`CVE�����-1`");
    // U+206A to U+206F are the deprecated format characters, U+2061 to U+2064 the invisible maths.
    expect(escapeCell(`a${codePoints(0x206a, 0x206f, 0x2061, 0x2064)}b`)).toBe("`a����b`");
  });

  it("never cuts a capped cell on a lone backslash, which would escape the fence", () => {
    // Every character escapes to two, so the cut lands mid-escape unless it is moved.
    const piped = escapeCell("|".repeat(5_000));
    expect(piped.match(/`/g)).toHaveLength(2);
    expect(piped.endsWith("|...`")).toBe(true);
    expect(piped).not.toMatch(/(^|[^\\])(\\\\)*\\\.\.\.`$/);
  });

  it("keeps a crafted package name inside one table cell", () => {
    const crafted = {
      ...REPORT,
      matches: [
        match(
          "CVE-2026-0003",
          "Critical",
          "npm",
          "evil | a\\|b ## pwned\n@roonga [click](https://example.invalid)",
          "1.0.0",
          { state: "wont-fix", versions: [] },
        ),
      ],
    };
    const markdown = renderReport(
      [summarizeImage({ image: "qcms-api", document: STATEMENT, report: crafted }, FLOORS)],
      FLOORS,
    );
    const row = markdown.split("\n").find((line) => line.includes("CVE-2026-0003"));
    expect(row).toBeDefined();
    // Counted by dropping backslash escapes first rather than with a lookbehind, which
    // a name containing a literal escaped pipe defeats.
    expect(row?.replace(/\\./g, "").split("|")).toHaveLength(8);
    expect(markdown).not.toMatch(/^## pwned/m);
  });
});

describe("the argument vector", () => {
  it("defaults both floors and reads them from the environment", () => {
    expect(parseArgv([], {}).failOn).toBe("critical");
    expect(parseArgv([], {}).notifyOn).toBe("high");
    expect(parseArgv([], { QCMS_IMAGE_SCAN_FAIL_ON: "high" }).failOn).toBe("high");
    expect(parseArgv(["--fail-on", "medium"], { QCMS_IMAGE_SCAN_FAIL_ON: "high" }).failOn).toBe(
      "medium",
    );
  });

  it("refuses a floor that is not a severity, instead of never matching one", () => {
    expect(() => parseArgv(["--notify-on", "urgent"], {})).toThrow(/unknown severity/);
  });
});

describe("end to end, with a stub scanner", () => {
  function stubScanner(root: string, report: unknown): string {
    const path = join(root, "stub-scanner.mjs");
    writeFileSync(
      path,
      `#!/usr/bin/env node\n` +
        `import { writeFileSync } from "node:fs";\n` +
        `const argv = process.argv.slice(2);\n` +
        `if (!argv[0].startsWith("sbom:")) { process.exit(2); }\n` +
        `writeFileSync(argv[argv.indexOf("--file") + 1], ${JSON.stringify(JSON.stringify(report))});\n`,
    );
    chmodSync(path, 0o755);
    return path;
  }

  function brokenScanner(root: string): string {
    const path = join(root, "broken-scanner.mjs");
    writeFileSync(
      path,
      `#!/usr/bin/env node\nprocess.stderr.write("could not fetch vulnerability database\\n");\nprocess.exit(1);\n`,
    );
    chmodSync(path, 0o755);
    return path;
  }

  function attestations(root: string): string {
    const attestationRoot = join(root, "attestations");
    for (const image of IMAGES) {
      mkdirSync(join(attestationRoot, image.name), { recursive: true });
      writeFileSync(
        join(attestationRoot, image.name, "spdx.dev-Document.json"),
        JSON.stringify(STATEMENT),
      );
    }
    return attestationRoot;
  }

  it("scans every image, writes both summaries, and exits clean when nothing blocks", () => {
    const root = scratch();
    const reportRoot = join(root, "report");
    const code = main(
      [
        "--attestations",
        attestations(root),
        "--report",
        reportRoot,
        "--scanner",
        stubScanner(root, REPORT),
        "--quiet",
      ],
      {},
    );

    expect(code).toBe(EXIT_OK);
    const summary = JSON.parse(readFileSync(join(reportRoot, "summary.json"), "utf8")) as {
      blocking: number;
      reported: number;
      reportedUnfixed: number;
      digest: string;
      images: { image: string }[];
    };
    expect(summary.images.map((entry) => entry.image)).toEqual(IMAGES.map((image) => image.name));
    expect(summary.blocking).toBe(0);
    expect(summary.reported).toBe(1);
    expect(summary.reportedUnfixed).toBe(1);
    expect(summary.digest).toMatch(/^[0-9a-f]{64}$/);
    const markdown = readFileSync(join(reportRoot, "summary.md"), "utf8");
    expect(markdown).toContain("## Image vulnerability scan");
    expect(markdown).toContain("CVE-2026-151128");
  });

  it("exits with the blocking code when a finding at the blocking floor has a published fix", () => {
    const root = scratch();
    const fixable = {
      ...REPORT,
      matches: [
        match("CVE-2026-0001", "Critical", "npm", "brace-expansion", "5.0.7", {
          state: "fixed",
          versions: ["5.0.9"],
        }),
      ],
    };
    expect(
      main(
        [
          "--attestations",
          attestations(root),
          "--report",
          join(root, "report"),
          "--scanner",
          stubScanner(root, fixable),
          "--quiet",
        ],
        {},
      ),
    ).toBe(EXIT_BLOCKED);
  });

  it("blocks a recorded-risk id that gains a published fix at the blocking floor", () => {
    const root = scratch();
    const fixable = {
      ...REPORT,
      matches: [
        match(RECORDED_RISK_IDS[0] ?? "", "Critical", "deb", "libtasn1-6", "4.19.0-2", {
          state: "fixed",
          versions: ["4.19.0-3"],
        }),
      ],
    };
    expect(
      main(
        [
          "--attestations",
          attestations(root),
          "--report",
          join(root, "report"),
          "--scanner",
          stubScanner(root, fixable),
          "--quiet",
        ],
        {},
      ),
    ).toBe(EXIT_BLOCKED);
  });

  it("blocks on an unfixed finding only when --fail-on-unfixed is given", () => {
    const root = scratch();
    const argv = [
      "--attestations",
      attestations(root),
      "--report",
      join(root, "report"),
      "--scanner",
      stubScanner(root, REPORT),
      "--quiet",
    ];
    expect(main(argv, {})).toBe(EXIT_OK);
    expect(main([...argv, "--fail-on-unfixed"], {})).toBe(EXIT_BLOCKED);
    expect(main(argv, { QCMS_IMAGE_SCAN_FAIL_ON_UNFIXED: "true" })).toBe(EXIT_BLOCKED);
  });

  it("throws rather than returning a verdict when the scanner itself fails", () => {
    const root = scratch();
    // A throw, never EXIT_BLOCKED: a broken scanner is not a statement about the images.
    expect(() =>
      main(
        [
          "--attestations",
          attestations(root),
          "--report",
          join(root, "report"),
          "--scanner",
          brokenScanner(root),
          "--quiet",
        ],
        {},
      ),
    ).toThrow();
  });

  it("refuses a missing SBOM rather than reporting an image as clean", () => {
    const root = scratch();
    expect(() =>
      main(
        [
          "--attestations",
          join(root, "empty"),
          "--report",
          join(root, "report"),
          "--scanner",
          stubScanner(root, REPORT),
          "--quiet",
        ],
        {},
      ),
    ).toThrow(/has no persisted SBOM/);
  });
});
