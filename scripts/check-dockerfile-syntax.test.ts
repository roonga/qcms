import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  PINNED_DIRECTIVE,
  WITHOUT_DIRECTIVE,
  classify,
  directiveLine,
  isDockerfile,
} from "./check-dockerfile-syntax.mjs";

const REPO_ROOT = new URL("../", import.meta.url);

const read = (path: string): string =>
  readFileSync(fileURLToPath(new URL(path, REPO_ROOT)), "utf8");

const trackedDockerfiles = (): string[] =>
  execFileSync("git", ["ls-files", "-z"], {
    cwd: fileURLToPath(REPO_ROOT),
    encoding: "utf8",
  })
    .split("\0")
    .filter((file) => file !== "" && isDockerfile(file));

/** The one file the gate records as carrying no directive. */
const EXEMPT = "docker/seed.Dockerfile";

describe("recognizing a Dockerfile by name", () => {
  it.each([
    "Dockerfile",
    "docker/api.Dockerfile",
    "packages/create-qcms-app/templates/common/docker/api.Dockerfile.tmpl",
  ])("matches %s", (path) => {
    expect(isDockerfile(path)).toBe(true);
  });

  it.each(["docker/compose.yml", "docs/Dockerfiles.md", "scripts/dockerfile.mjs"])(
    "does not match %s",
    (path) => {
      expect(isDockerfile(path)).toBe(false);
    },
  );
});

describe("reading the parser directive", () => {
  it("takes the directive from the leading comment block", () => {
    expect(directiveLine("# syntax=docker/dockerfile:1.20\nFROM scratch\n")).toBe(
      "# syntax=docker/dockerfile:1.20",
    );
  });

  it("reads past a leading comment that is not the directive", () => {
    expect(directiveLine("# a note\n# syntax=docker/dockerfile:1.20\nFROM scratch\n")).toBe(
      "# syntax=docker/dockerfile:1.20",
    );
  });

  it("ignores a `# syntax=` comment after the first instruction", () => {
    expect(directiveLine("FROM scratch\n# syntax=docker/dockerfile:1.20\n")).toBeUndefined();
  });

  it("reports no directive when there is none", () => {
    expect(directiveLine("ARG BASE=scratch\nFROM ${BASE}\n")).toBeUndefined();
  });

  it("drops a trailing carriage return so a CRLF file is not read as unpinned", () => {
    expect(directiveLine("# syntax=docker/dockerfile:1.20\r\nFROM scratch\r\n")).toBe(
      "# syntax=docker/dockerfile:1.20",
    );
  });
});

describe("classifying the tree", () => {
  it("records the one directive-free Dockerfile by name", () => {
    expect(WITHOUT_DIRECTIVE).toEqual([EXEMPT]);
  });

  it("accepts the pin and the recorded directive-free file", () => {
    expect(
      classify([
        { file: "docker/api.Dockerfile", directive: PINNED_DIRECTIVE },
        { file: EXEMPT, directive: undefined },
      ]),
    ).toEqual({ unpinned: [], undeclared: [], stale: [] });
  });

  it("names a floating major tag and the file it is in", () => {
    const { unpinned } = classify([
      { file: "docker/api.Dockerfile", directive: "# syntax=docker/dockerfile:1" },
      { file: EXEMPT, directive: undefined },
    ]);
    expect(unpinned).toEqual(["docker/api.Dockerfile: # syntax=docker/dockerfile:1"]);
  });

  it("names a Dockerfile that lost its directive rather than tolerating it", () => {
    const { undeclared } = classify([
      { file: "docker/api.Dockerfile", directive: undefined },
      { file: EXEMPT, directive: undefined },
    ]);
    expect(undeclared).toEqual(["docker/api.Dockerfile"]);
  });

  it("reports an exemption whose file now carries a directive", () => {
    const { stale } = classify([{ file: EXEMPT, directive: PINNED_DIRECTIVE }]);
    expect(stale).toEqual([EXEMPT]);
  });
});

describe("the tree this gate guards", () => {
  it("finds every Dockerfile, images and scaffold templates alike", () => {
    const files = trackedDockerfiles();
    expect(files).toContain("docker/api.Dockerfile");
    expect(files).toContain("docker/lgtm.Dockerfile");
    expect(files).toContain("packages/create-qcms-app/templates/common/docker/api.Dockerfile.tmpl");
    expect(files.length).toBeGreaterThan(WITHOUT_DIRECTIVE.length);
  });

  it("classifies the committed tree clean", () => {
    const dockerfiles = trackedDockerfiles().map((file) => ({
      file,
      directive: directiveLine(read(file)),
    }));
    expect(classify(dockerfiles)).toEqual({ unpinned: [], undeclared: [], stale: [] });
  });

  it("pins the minor version the COPY --parents floor needs", () => {
    expect(PINNED_DIRECTIVE).toBe("# syntax=docker/dockerfile:1.20");
  });
});
