import { describe, expect, it } from "vitest";

import {
  ACCEPTED_IDS,
  baseReferenceFrom,
  compareAgainstBase,
  namedTrigger,
  renderWatch,
  splitByBaseCarriage,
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
  type = "deb",
) {
  return {
    vulnerability: { id, severity, fix },
    artifact: { type, name, version },
  };
}

function report(matches: ReturnType<typeof match>[]) {
  return findings({ matches });
}

const IMAGE_MATCHES = [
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
];

const IMAGE = report(IMAGE_MATCHES);

/** A base move cannot clear this one whatever that base carries. */
const APPLICATION_TREE = match(
  "CVE-2026-7777",
  "High",
  "undici",
  "6.28.0",
  { state: "not-fixed", versions: [] },
  "npm",
);

/** Non-empty, so the condition is evaluated, and carrying no accepted id, so it reads as met. */
const CLEARED_BASE = report([
  match("CVE-2026-41992", "High", "gzip", "1.13-1", { state: "fixed", versions: ["1.13-2"] }),
]);

const MET_TRIGGER = namedTrigger(CLEARED_BASE);

const BASE_ARGUMENTS = {
  base: "node:26-trixie-slim",
  floor: "high",
  databaseBuilt: "2026-12-14T00:00:00Z",
  named: MET_TRIGGER,
  setAside: 0,
};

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

  it("sets aside a finding on a package the base does not provide", () => {
    const mixed = unfixedInImages([report([...IMAGE_MATCHES, APPLICATION_TREE])], "high");
    const { watched, setAside } = splitByBaseCarriage(mixed);
    expect(setAside.map((finding) => `${finding.id} ${finding.name}`)).toEqual([
      "CVE-2026-7777 undici",
    ]);
    expect(watched.every((finding) => finding.ecosystem === "deb")).toBe(true);
  });

  it("keeps an application-tree row out of the verdict it would otherwise read as absent", () => {
    const mixed = unfixedInImages([report([...IMAGE_MATCHES, APPLICATION_TREE])], "high");
    const unfiltered = compareAgainstBase(mixed, []);
    const filtered = compareAgainstBase(splitByBaseCarriage(mixed).watched, []);
    expect(unfiltered.filter((row) => row.id === "CVE-2026-7777")).toHaveLength(1);
    expect(filtered.filter((row) => row.id === "CVE-2026-7777")).toHaveLength(0);
  });
});

describe("the condition the standing instruction names", () => {
  it("reads as met only when every accepted id is absent from a base that matched something", () => {
    expect(MET_TRIGGER.met).toBe(true);
    expect(MET_TRIGGER.evaluated).toBe(true);
    const stillThere = namedTrigger(
      report([
        match("CVE-2026-5450", "Critical", "libc6", "2.41-12+deb13u3", {
          state: "wont-fix",
          versions: [],
        }),
      ]),
    );
    expect(stillThere.met).toBe(false);
    expect(stillThere.ids.find((row) => row.id === "CVE-2026-5450")?.state).toBe("unfixed");
  });

  it("counts an accepted id with a published fix there as not cleared", () => {
    const fixable = namedTrigger(
      report([
        match("CVE-2026-8376", "Critical", "perl-base", "5.40.1-6", {
          state: "fixed",
          versions: ["5.40.1-6+deb13u1"],
        }),
      ]),
    );
    expect(fixable.met).toBe(false);
    expect(fixable.ids.find((row) => row.id === "CVE-2026-8376")?.state).toBe("fixable");
  });

  it("reports the observed version of each package the instruction names a version for", () => {
    const named = namedTrigger(
      report([
        match("CVE-2026-9999", "High", "libc6", "2.41-12+deb13u6", {
          state: "wont-fix",
          versions: [],
        }),
      ]),
    );
    expect(named.carried["libc6"]).toBe("2.41-12+deb13u6");
    expect(named.carried["perl-base"]).toBe("");
    const rendered = renderWatch({ ...BASE_ARGUMENTS, rows: [], named });
    expect(rendered).toContain("2.41-12+deb13u6");
    expect(rendered).toContain("no finding in that base");
  });

  it("covers every id the instruction accepted", () => {
    expect(ACCEPTED_IDS).toContain("CVE-2026-5450");
    expect(MET_TRIGGER.ids.map((row) => row.id)).toEqual([...ACCEPTED_IDS]);
  });

  it("is not evaluated at all when the base scan matched nothing", () => {
    // Every accepted id looks absent from an empty report, which is the clean answer for the
    // wrong reason, so neither `met` nor a per-id verdict may be claimed from one.
    const unevaluated = namedTrigger([]);
    expect(unevaluated.evaluated).toBe(false);
    expect(unevaluated.met).toBe(false);
    expect(unevaluated.ids.map((row) => row.state)).toEqual(ACCEPTED_IDS.map(() => "unknown"));
    const rendered = renderWatch({ ...BASE_ARGUMENTS, rows: [], named: unevaluated });
    expect(rendered).toContain("was not evaluated this week");
    expect(rendered).not.toContain("a decision owed");
  });
});

describe("what a move to the base would buy", () => {
  const watched = splitByBaseCarriage(unfixedInImages([IMAGE], "high")).watched;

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

  it("keeps the named condition apart from the wider count", () => {
    const clear = compareAgainstBase(
      watched,
      report([
        match("CVE-2026-41992", "High", "gzip", "1.13-1", {
          state: "fixed",
          versions: ["1.13-2"],
        }),
      ]),
    );
    const rendered = renderWatch({ ...BASE_ARGUMENTS, rows: clear });
    expect(rendered).toContain("The condition the instruction names");
    expect(rendered).toContain("The wider count");
    expect(rendered).toContain("a decision owed");
    expect(rendered).toContain("`CVE-2026-5450`");

    const stuck = renderWatch({
      ...BASE_ARGUMENTS,
      named: namedTrigger(
        report([
          match("CVE-2026-5450", "Critical", "libc6", "2.41-12+deb13u3", {
            state: "wont-fix",
            versions: [],
          }),
        ]),
      ),
      rows: compareAgainstBase(
        watched,
        report([
          match("CVE-2026-5450", "Critical", "libc6", "2.41-12+deb13u3", {
            state: "wont-fix",
            versions: [],
          }),
        ]),
      ),
    });
    expect(stuck).not.toContain("a decision owed");
    expect(stuck).toContain("does not read as met");
    expect(stuck).toContain("not the clean win");
  });

  it("says how many it set aside, and why, rather than hiding them", () => {
    const rendered = renderWatch({ ...BASE_ARGUMENTS, rows: [], setAside: 3 });
    expect(rendered).toContain("3 finding(s) on packages outside the base");
    expect(rendered).toContain("nothing else for a base move to clear");
  });
});

describe("the digest the weekly silence turns on", () => {
  const watched = splitByBaseCarriage(unfixedInImages([IMAGE], "high")).watched;
  const base = report([
    match("CVE-2026-41992", "High", "gzip", "1.13-1", { state: "fixed", versions: ["1.13-2"] }),
  ]);

  it("moves when an id changes its verdict", () => {
    const before = watchDigest(compareAgainstBase(watched, base), MET_TRIGGER);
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
      MET_TRIGGER,
    );
    expect(after).not.toBe(before);
  });

  it("moves when the named condition changes, with the wider set unmoved", () => {
    const rows = compareAgainstBase(watched, base);
    const moved = namedTrigger(
      report([
        match("CVE-2026-5450", "Critical", "libc6", "2.41-12+deb13u3", {
          state: "wont-fix",
          versions: [],
        }),
      ]),
    );
    expect(watchDigest(rows, moved)).not.toBe(watchDigest(rows, MET_TRIGGER));
  });

  it("holds still when the answer has not changed", () => {
    expect(watchDigest(compareAgainstBase(watched, base), MET_TRIGGER)).toBe(
      watchDigest(compareAgainstBase(watched, base), MET_TRIGGER),
    );
  });
});
