import { describe, expect, it } from "vitest";

import {
  baseReferenceFrom,
  compareAgainstBase,
  renderWatch,
  unfixedInImages,
  watchDigest,
} from "./image-base-watch.mjs";
import { findings } from "./image-scan.mjs";

function match(
  id: string,
  severity: string,
  name: string,
  version: string,
  fix: { state: string; versions: string[] },
) {
  return {
    vulnerability: { id, severity, fix },
    artifact: { type: "deb", name, version },
  };
}

function report(matches: ReturnType<typeof match>[]) {
  return findings({ matches });
}

const IMAGE = report([
  match("CVE-2026-5450", "Critical", "libc6", "2.36-9+deb12u14", {
    state: "wont-fix",
    versions: [],
  }),
  match("CVE-2026-5450", "Critical", "libc-bin", "2.36-9+deb12u14", {
    state: "wont-fix",
    versions: [],
  }),
  match("CVE-2026-41992", "High", "gzip", "1.12-1", { state: "wont-fix", versions: [] }),
  match("CVE-2026-54369", "High", "libacl1", "2.3.1-3", { state: "not-fixed", versions: [] }),
  // Below the floor, and so no part of the question.
  match("CVE-2026-0001", "Medium", "gzip", "1.12-1", { state: "wont-fix", versions: [] }),
  // Fixable here already: the base move is not what clears it.
  match("CVE-2025-6020", "High", "libpam0g", "1.5.2-6+deb12u2", {
    state: "fixed",
    versions: ["1.5.2-6+deb12u3"],
  }),
]);

describe("deriving the watched reference", () => {
  it("takes the tag from the FROM line and drops the digest", () => {
    expect(baseReferenceFrom("FROM node:26-bookworm-slim@sha256:abc AS build\n")).toBe(
      "node:26-trixie-slim",
    );
  });

  it("refuses a base it cannot compare, rather than comparing an image with itself", () => {
    expect(() => baseReferenceFrom("FROM node:26-trixie-slim\n")).toThrow(/already moved/);
    expect(() => baseReferenceFrom("FROM debian:12-slim\n")).toThrow(/FROM `?node/);
  });
});

describe("the set the question is asked about", () => {
  it("takes only unfixed findings at or above the floor, once per package", () => {
    const watched = unfixedInImages([IMAGE, IMAGE], "high");
    expect(watched.map((finding) => `${finding.id} ${finding.name}`)).toEqual([
      "CVE-2026-5450 libc-bin",
      "CVE-2026-5450 libc6",
      "CVE-2026-41992 gzip",
      "CVE-2026-54369 libacl1",
    ]);
  });
});

describe("what a move to the base would buy", () => {
  const watched = unfixedInImages([IMAGE], "high");

  it("sorts an id into absent, fixable there, or unfixed there", () => {
    const base = report([
      match("CVE-2026-41992", "High", "gzip", "1.13-1", {
        state: "fixed",
        versions: ["1.13-2"],
      }),
      match("CVE-2026-54369", "High", "libacl1", "2.3.2-1", { state: "wont-fix", versions: [] }),
    ]);
    expect(compareAgainstBase(watched, base).map((row) => [row.id, row.state, row.fix])).toEqual([
      ["CVE-2026-5450", "gone", ""],
      ["CVE-2026-41992", "fixable", "1.13-2"],
      ["CVE-2026-54369", "unfixed", ""],
    ]);
  });

  it("names the trigger only when nothing is left unfixed in that base", () => {
    const clear = compareAgainstBase(
      watched,
      report([
        match("CVE-2026-41992", "High", "gzip", "1.13-1", {
          state: "fixed",
          versions: ["1.13-2"],
        }),
      ]),
    );
    const rendered = renderWatch({
      base: "node:26-trixie-slim",
      floor: "high",
      rows: clear,
      databaseBuilt: "2026-12-14T00:00:00Z",
    });
    expect(rendered).toContain("open the base-move lane");
    expect(rendered).toContain("`CVE-2026-5450`");

    const stuck = renderWatch({
      base: "node:26-trixie-slim",
      floor: "high",
      rows: compareAgainstBase(
        watched,
        report([
          match("CVE-2026-5450", "Critical", "libc6", "2.41-12+deb13u3", {
            state: "wont-fix",
            versions: [],
          }),
        ]),
      ),
      databaseBuilt: "2026-12-14T00:00:00Z",
    });
    expect(stuck).not.toContain("open the base-move lane");
    expect(stuck).toContain("not the clean win yet");
  });

  it("says so plainly when there is nothing to compare", () => {
    expect(
      renderWatch({
        base: "node:26-trixie-slim",
        floor: "high",
        rows: [],
        databaseBuilt: "2026-12-14T00:00:00Z",
      }),
    ).toContain("nothing for a base move to clear");
  });
});

describe("the digest the weekly silence turns on", () => {
  const watched = unfixedInImages([IMAGE], "high");
  const base = report([
    match("CVE-2026-41992", "High", "gzip", "1.13-1", { state: "fixed", versions: ["1.13-2"] }),
  ]);

  it("moves when an id changes its verdict", () => {
    const before = watchDigest(compareAgainstBase(watched, base));
    const after = watchDigest(
      compareAgainstBase(
        watched,
        report([
          match("CVE-2026-41992", "High", "gzip", "1.13-1", {
            state: "wont-fix",
            versions: [],
          }),
        ]),
      ),
    );
    expect(after).not.toBe(before);
  });

  it("holds still when the answer has not changed", () => {
    expect(watchDigest(compareAgainstBase(watched, base))).toBe(
      watchDigest(compareAgainstBase(watched, base)),
    );
  });
});
