#!/usr/bin/env node
// @ts-check
/**
 * Answers one question the trixie standing instruction needs answered every week (#894, #969):
 * of the findings these images report with no fix in this distribution, which would a move to the
 * trixie base clear, which would it make actionable, and which would it leave. It reports and
 * never blocks. The reference is derived from `docker/*.Dockerfile`, so a Node major bump carries
 * it without a second copy to drift.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { IMAGES } from "./build-images.mjs";
import { REPOSITORY_ROOT } from "./docker.mjs";
import { atOrAbove, escapeCell, findings, FIXED, severityRank } from "./image-scan.mjs";

export const EXIT_OK = 0;
export const EXIT_ERROR = 1;

/** The suite the standing instruction is about: the same tag, one Debian release on. */
const BOOKWORM = "bookworm";
const TRIXIE = "trixie";

/**
 * The digest is deliberately dropped: the question is what the newest PUBLISHED trixie image
 * carries, which is what a base-move lane would pin.
 *
 * @param {string} dockerfile
 * @returns {string}
 */
export function baseReferenceFrom(dockerfile) {
  const from = /^FROM\s+(node:\S+)/m.exec(dockerfile)?.[1];
  if (from === undefined) {
    throw new Error(
      "image-base-watch: no `FROM node:...` line to derive the watched reference from. Either the base moved off the Node image or this is reading the wrong file.",
    );
  }
  const tag = from.split("@")[0];
  if (!tag.includes(BOOKWORM)) {
    throw new Error(
      `image-base-watch: the base is ${JSON.stringify(tag)}, which does not name ${BOOKWORM}. The watch exists to compare bookworm with ${TRIXIE}; if the base has already moved, delete it rather than letting it compare an image with itself.`,
    );
  }
  return tag.replace(BOOKWORM, TRIXIE);
}

/**
 * Keyed on the advisory id alone. A fix state is per package, but the standing instruction is
 * phrased per id and a move is taken or not taken for the whole set.
 *
 * @param {ReturnType<typeof findings>} list
 * @returns {Map<string, ReturnType<typeof findings>>}
 */
export function byId(list) {
  /** @type {Map<string, ReturnType<typeof findings>>} */
  const index = new Map();
  for (const finding of list) {
    const existing = index.get(finding.id);
    if (existing === undefined) index.set(finding.id, [finding]);
    else existing.push(finding);
  }
  return index;
}

/**
 * @param {ReturnType<typeof findings>[]} imageReports
 * @param {string} floor
 * @returns {ReturnType<typeof findings>}
 */
export function unfixedInImages(imageReports, floor) {
  /** @type {Map<string, any>} */
  const rows = new Map();
  for (const list of imageReports) {
    for (const finding of atOrAbove(list, floor, true)) {
      if (finding.fixState === FIXED) continue;
      const key = [finding.id, finding.ecosystem, finding.name, finding.version].join("|");
      if (!rows.has(key)) rows.set(key, finding);
    }
  }
  return [...rows.values()].sort(
    (left, right) =>
      severityRank(right.severity) - severityRank(left.severity) ||
      left.id.localeCompare(right.id) ||
      left.name.localeCompare(right.name),
  );
}

/**
 * `gone`: the base does not carry the id at all. `fixable`: it does, with a published fix, so the
 * move converts a silent finding into an actionable one. `unfixed`: the move buys nothing for it.
 *
 * @param {ReturnType<typeof findings>} watched
 * @param {ReturnType<typeof findings>} base
 * @returns {{ id: string, severity: string, packages: string[], state: "gone" | "fixable" | "unfixed", fix: string }[]}
 */
export function compareAgainstBase(watched, base) {
  const baseById = byId(base);
  const ids = new Map();
  for (const finding of watched) {
    if (!ids.has(finding.id)) ids.set(finding.id, { severity: finding.severity, packages: [] });
    ids.get(finding.id).packages.push(`${finding.name}@${finding.version}`);
  }
  return [...ids.entries()]
    .map(([id, { severity, packages }]) => {
      const inBase = baseById.get(id) ?? [];
      const fixes = inBase.filter((finding) => finding.fixState === FIXED);
      const state = inBase.length === 0 ? "gone" : fixes.length > 0 ? "fixable" : "unfixed";
      return {
        id,
        severity,
        packages: [...new Set(packages)].sort(),
        state: /** @type {"gone" | "fixable" | "unfixed"} */ (state),
        fix: [...new Set(fixes.flatMap((finding) => finding.fixVersions))].sort().join(", "),
      };
    })
    .sort(
      (left, right) =>
        severityRank(right.severity) - severityRank(left.severity) ||
        left.id.localeCompare(right.id),
    );
}

/**
 * @param {{ base: string, floor: string, rows: ReturnType<typeof compareAgainstBase>, databaseBuilt: string }} input
 * @returns {string}
 */
export function renderWatch({ base, floor, rows, databaseBuilt }) {
  const counts = {
    gone: rows.filter((row) => row.state === "gone").length,
    fixable: rows.filter((row) => row.state === "fixable").length,
    unfixed: rows.filter((row) => row.state === "unfixed").length,
  };
  const lines = [`### Would a move to \`${base}\` clear them?`, ""];
  lines.push(
    `The standing instruction of 2026-09-19 (issue #894) is to move the base once a published trixie image carries fixes for the findings this distribution has none for. This is that check, run weekly against the newest published \`${base}\`, scanned base-only rather than through one of these images, with the vulnerability database built ${escapeCell(databaseBuilt)}. It blocks nothing and is in no required check.`,
  );
  lines.push("");
  if (rows.length === 0) {
    lines.push(
      `Nothing at or above \`${floor}\` is reported without a fix in these images this week, so there is nothing for a base move to clear.`,
    );
    lines.push("");
    return lines.join("\n");
  }
  lines.push(
    `Of ${String(rows.length)} advisory id(s) at or above \`${floor}\` with no fix in this distribution: **${String(counts.gone)} absent** from that base, **${String(counts.fixable)} present with a published fix** there, and **${String(counts.unfixed)} still unfixed** there.`,
  );
  lines.push("");
  if (counts.unfixed === 0) {
    lines.push(
      `**None of them is still unfixed in \`${base}\`. That is the trigger the standing instruction names: open the base-move lane, with this scan as the before-and-after measure.**`,
    );
  } else {
    lines.push(
      `The move is not the clean win yet: ${String(counts.unfixed)} id(s) are unfixed in that base too, so it would convert the rest into findings a published fix can clear and leave those where they are.`,
    );
  }
  lines.push("");
  lines.push("| Severity | Advisory | Package in these images | In that base |");
  lines.push("| --- | --- | --- | --- |");
  for (const row of rows) {
    const verdict =
      row.state === "gone"
        ? "absent"
        : row.state === "fixable"
          ? `fixed: ${row.fix}`
          : "present, no fix";
    lines.push(
      `| ${escapeCell(row.severity)} | ${escapeCell(row.id)} | ${escapeCell(row.packages.join(", "))} | ${escapeCell(verdict)} |`,
    );
  }
  lines.push("");
  return lines.join("\n");
}

/**
 * The scheduled job stays silent while this does not move, so it covers the verdict per id and
 * not the counts, which drift with findings below the floor.
 *
 * @param {ReturnType<typeof compareAgainstBase>} rows
 * @returns {string}
 */
export function watchDigest(rows) {
  return createHash("sha256")
    .update(rows.map((row) => [row.id, row.state, row.fix].join("|")).join("\n"))
    .digest("hex");
}

/**
 * `registry:` and not `docker:`: the image is read from the registry without a daemon pull, so
 * this job needs no Docker and no credential for a public base.
 *
 * @param {string} scanner
 * @param {string} reference
 * @param {string} reportPath
 * @returns {any}
 */
export function runScanner(scanner, reference, reportPath) {
  execFileSync(scanner, [`registry:${reference}`, "--output", "json", "--file", reportPath], {
    stdio: ["ignore", "inherit", "inherit"],
    windowsHide: true,
  });
  return JSON.parse(readFileSync(reportPath, "utf8"));
}

/**
 * @param {string[]} argv
 * @param {Record<string, string | undefined>} [env]
 */
export function parseArgv(argv, env = process.env) {
  const value = (flag, fallback) => {
    const index = argv.indexOf(flag);
    if (index === -1) return fallback;
    const next = argv[index + 1];
    if (next === undefined || next.startsWith("--")) {
      throw new Error(`image-base-watch: ${flag} needs a value, for example ${flag} ${fallback}`);
    }
    return next;
  };
  const floor = value("--notify-on", env.QCMS_IMAGE_SCAN_NOTIFY_ON ?? "high");
  severityRank(floor);
  return {
    reportRoot: value("--report", join(REPOSITORY_ROOT, "dist-image-scan")),
    outputRoot: value("--out", join(REPOSITORY_ROOT, "dist-image-base-watch")),
    dockerfile: value("--dockerfile", join(REPOSITORY_ROOT, IMAGES[0].dockerfile)),
    base: value("--base", ""),
    scanner: value("--scanner", env.QCMS_GRYPE_BIN ?? "grype"),
    floor,
  };
}

export function main(argv = process.argv.slice(2), env = process.env) {
  const options = parseArgv(argv, env);
  const base =
    options.base === ""
      ? baseReferenceFrom(readFileSync(options.dockerfile, "utf8"))
      : options.base;
  mkdirSync(options.outputRoot, { recursive: true });

  const imageReports = IMAGES.map((image) => {
    const reportPath = join(options.reportRoot, `${image.name}.grype.json`);
    if (!existsSync(reportPath)) {
      throw new Error(
        `image-base-watch: ${image.name} has no scan report at ${reportPath}. Run \`pnpm qcms:scan-images\` first; this compares its findings with the base and produces none of its own.`,
      );
    }
    return findings(JSON.parse(readFileSync(reportPath, "utf8")));
  });

  const report = runScanner(options.scanner, base, join(options.outputRoot, "base.grype.json"));
  const databaseBuilt = String(report?.descriptor?.db?.status?.built ?? "");
  if (databaseBuilt === "") {
    throw new Error(
      "image-base-watch: the base scan carries no vulnerability database build date, so a clean comparison would be clean for the wrong reason.",
    );
  }

  const rows = compareAgainstBase(unfixedInImages(imageReports, options.floor), findings(report));
  const markdown = renderWatch({ base, floor: options.floor, rows, databaseBuilt });
  writeFileSync(join(options.outputRoot, "summary.md"), markdown);
  writeFileSync(
    join(options.outputRoot, "summary.json"),
    `${JSON.stringify({ base, floor: options.floor, databaseBuilt, digest: watchDigest(rows), rows }, null, 2)}\n`,
  );
  process.stdout.write(`${markdown}\n`);
  return EXIT_OK;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = main();
  } catch (error) {
    process.exitCode = EXIT_ERROR;
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  }
}
