import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { mismatch, pinnedVersion } from "./check-pnpm-pin.mjs";

const REPO_ROOT = new URL("../", import.meta.url);
const read = (path: string): string =>
  readFileSync(fileURLToPath(new URL(path, REPO_ROOT)), "utf8");

const manifest = (packageManager: unknown): string => JSON.stringify({ packageManager });

const INSTALLERS = [
  "docker/api.Dockerfile",
  "docker/portal.Dockerfile",
  "docker/admin.Dockerfile",
  "packages/create-qcms-app/templates/common/docker/api.Dockerfile.tmpl",
  "packages/create-qcms-app/templates/common/docker/portal.Dockerfile.tmpl",
  "packages/create-qcms-app/templates/common/docker/admin.Dockerfile.tmpl",
];

describe("reading the packageManager pin", () => {
  it("takes the exact version", () => {
    expect(pinnedVersion(manifest("pnpm@11.18.0"))).toBe("11.18.0");
  });

  it("drops an integrity suffix", () => {
    expect(pinnedVersion(manifest("pnpm@11.18.0+sha512.abc123"))).toBe("11.18.0");
  });

  it.each([undefined, "pnpm@11", "pnpm@^11.18.0", "yarn@4.5.0", 11])(
    "refuses %j, which is not an exact pnpm pin",
    (value) => {
      expect(() => pinnedVersion(manifest(value))).toThrow(/exact pnpm@/);
    },
  );

  it("reads the root package.json pin", () => {
    expect(pinnedVersion(read("package.json"))).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe("comparing the installed pnpm with the pin", () => {
  it("passes on the same version, ignoring the trailing newline", () => {
    expect(mismatch("11.18.0", "11.18.0\n")).toBeNull();
  });

  it("names both versions and the fix on a mismatch", () => {
    const failure = mismatch("11.18.0", "12.14.0\n");
    expect(failure).toContain("12.14.0");
    expect(failure).toContain("npm install --global pnpm@11.18.0");
  });

  it("fails on empty output", () => {
    expect(mismatch("11.18.0", "")).toContain("(no output)");
  });
});

describe("where pnpm is installed", () => {
  it.each(INSTALLERS)("%s installs the packageManager pin, not Corepack", (path) => {
    const text = read(path);
    expect(text).not.toMatch(/corepack enable|corepack@/);
    expect(text).toContain('COPY package.json ./\nRUN npm install --global "pnpm@$(node -p');
    expect(text).toContain("packageManager");
  });

  it("the dev container installs the pin and checks it before installing dependencies", () => {
    const text = read(".devcontainer/post-create.sh");
    expect(text).not.toMatch(/corepack enable|corepack@/);
    const check = text.indexOf("node scripts/check-pnpm-pin.mjs");
    expect(check).toBeGreaterThan(-1);
    expect(check).toBeLessThan(text.indexOf("pnpm install --frozen-lockfile"));
  });

  it("CI runs the check", () => {
    expect(read(".github/workflows/ci.yml")).toMatch(
      /^\s+- run: node scripts\/check-pnpm-pin\.mjs$/m,
    );
  });
});
