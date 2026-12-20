import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { APPEARANCE_COLOR_TOKENS, PALETTE_KINDS } from "./appearance.js";
import { styleDefaultValue, validateStyleValue } from "./style.js";
import {
  isLiveStyleHook,
  MODE_SECTIONS,
  STYLE_HOOK_GROUPS,
  STYLE_HOOKS,
  STYLE_SECTIONS,
  type StyleHook,
  type StyleHookType,
  styleHookByName,
  TEMPLATE_VERSION,
} from "./style-hooks.js";
import { shippedAppearances } from "./test-support/style.js";

const SNAPSHOT = "./__snapshots__/style-hooks.json";
const SNAPSHOT_PATH = path.join(import.meta.dirname, SNAPSHOT);

interface ContractRow {
  readonly name: string;
  readonly type: StyleHookType;
  readonly sections: readonly string[];
  readonly since: number;
  readonly deprecatedIn?: number;
  readonly replacedBy?: string;
  readonly removedIn?: number;
}

interface Contract {
  readonly templateVersion: number;
  readonly hooks: readonly ContractRow[];
}

function contractOf(hooks: readonly StyleHook[]): Contract {
  return {
    templateVersion: TEMPLATE_VERSION,
    hooks: hooks.map((entry) => ({
      name: entry.name,
      type: entry.type,
      sections: entry.sections,
      since: entry.since,
      ...(entry.deprecatedIn === undefined ? {} : { deprecatedIn: entry.deprecatedIn }),
      ...(entry.replacedBy === undefined ? {} : { replacedBy: entry.replacedBy }),
      ...(entry.removedIn === undefined ? {} : { removedIn: entry.removedIn }),
    })),
  };
}

function git(args: readonly string[]): string | undefined {
  try {
    // eslint-disable-next-line sonarjs/no-os-command-from-path -- no shell runs and git has no fixed path across hosts; the arguments are this file's constants, the DEFAULT_BRANCH ref name and git's own output
    return execFileSync("git", args, {
      cwd: import.meta.dirname,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
    });
  } catch {
    return undefined;
  }
}

/**
 * The snapshot at the merge base with the default branch, so a branch that rewrites the snapshot
 * is still held to the contract it started from. Without that history (no git, or a shallow clone
 * without the branch) it falls back to the working tree's copy, read before `-u` rewrites it.
 */
function baselineContract(): { readonly contract: Contract; readonly from: string } | undefined {
  const branch = process.env["DEFAULT_BRANCH"] ?? "main";
  const relative = git(["ls-files", "--full-name", "--", SNAPSHOT_PATH])?.trim();
  for (const ref of [`origin/${branch}`, branch]) {
    const base = git(["merge-base", ref, "HEAD"])?.trim();
    if (base === undefined || base === "" || relative === undefined || relative === "") continue;
    const text = git(["show", `${base}:${relative}`]);
    if (text !== undefined) return { contract: JSON.parse(text) as Contract, from: base };
  }
  return existsSync(SNAPSHOT_PATH)
    ? { contract: JSON.parse(readFileSync(SNAPSHOT_PATH, "utf8")) as Contract, from: "worktree" }
    : undefined;
}

const RESOLVED = baselineContract();
const BASELINE = RESOLVED?.contract;

type Lookup = (name: string) => StyleHook | undefined;

/** How a hook's shape moved away from a file written against the baseline, or null. */
function shapeChange(before: ContractRow, after: StyleHook, lookup: Lookup): string | null {
  const honoured = after.replacedBy === undefined ? after : lookup(after.replacedBy);
  if (honoured === undefined) return "replacedBy names no hook";
  if (honoured.type.kind !== before.type.kind) return "type changed";
  if (!before.sections.every((section) => honoured.sections.includes(section as never))) {
    return "a section was taken away";
  }
  return narrowed(before.type, honoured.type) ? "range narrowed" : null;
}

/**
 * Why a change to one hook, within the baseline's template version, breaks a file written against
 * it, or null when it does not. Deprecation only announces a break: the break itself waits for a
 * new template version (decision 31). A renamed hook is held through the hook it now names.
 */
function breakingChange(
  before: ContractRow,
  after: StyleHook | undefined,
  version: number = TEMPLATE_VERSION,
  lookup: Lookup = styleHookByName,
): string | null {
  if (after === undefined) return "removed from the registry; keep the row and set removedIn";
  if (after.removedIn !== undefined && after.deprecatedIn === undefined) {
    return "removed without deprecatedIn";
  }
  if (after.removedIn !== undefined && after.removedIn <= version) {
    return "removed within the template version";
  }
  return shapeChange(before, after, lookup);
}

/**
 * Across a template version bump, a hook may break only if the baseline already deprecated it in
 * an earlier version, and a removed hook keeps its row with removedIn.
 */
function bumpedChange(
  before: ContractRow,
  after: StyleHook | undefined,
  version: number,
  lookup: Lookup,
): string | null {
  if (after === undefined) return "deleted; keep the row and set removedIn";
  const change =
    after.removedIn !== undefined && after.removedIn <= version
      ? "removed"
      : shapeChange(before, after, lookup);
  if (change === null) return null;
  const announced = before.deprecatedIn !== undefined && before.deprecatedIn < version;
  return announced ? null : `${change} without deprecatedIn in an earlier version`;
}

/** Every baseline hook the registry breaks at `version`, as `name: reason`. */
function contractBreaks(
  baseline: Contract,
  hooks: readonly StyleHook[],
  version: number,
): string[] {
  const lookup: Lookup = (name) => hooks.find((entry) => entry.name === name);
  if (version < baseline.templateVersion) return ["the template version went backwards"];
  return baseline.hooks.flatMap((before) => {
    const after = lookup(before.name);
    const reason =
      version === baseline.templateVersion
        ? breakingChange(before, after, version, lookup)
        : bumpedChange(before, after, version, lookup);
    return reason === null ? [] : [`${before.name}: ${reason}`];
  });
}

function narrowed(before: StyleHookType, after: StyleHookType): boolean {
  if (before.kind === "keyword" && after.kind === "keyword") {
    return !before.values.every((keyword) => after.values.includes(keyword));
  }
  if (before.kind === "number" && after.kind === "number" && !before.integer && after.integer) {
    return true;
  }
  if ("min" in before && "min" in after) {
    const unitChanged = "unit" in before && "unit" in after && before.unit !== after.unit;
    return unitChanged || after.min > before.min || after.max < before.max;
  }
  return false;
}

describe("the hook registry", () => {
  it("holds the 115 approved hooks of template version 1, each named once", () => {
    expect(TEMPLATE_VERSION).toBe(1);
    expect(STYLE_HOOKS.filter(isLiveStyleHook)).toHaveLength(115);
    expect(new Set(STYLE_HOOKS.map((entry) => entry.name)).size).toBe(STYLE_HOOKS.length);
    for (const entry of STYLE_HOOKS) {
      expect(entry.name).toMatch(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u);
      expect(styleHookByName(entry.name)).toBe(entry);
      expect(entry.since).toBe(1);
      expect(STYLE_HOOK_GROUPS).toContain(entry.group);
      expect(entry.description).not.toMatch(/\|/u);
    }
  });

  it("counts the groups as the approved table does", () => {
    const counts = Object.fromEntries(
      STYLE_HOOK_GROUPS.map((group) => [
        group,
        STYLE_HOOKS.filter((entry) => entry.group === group).length,
      ]),
    );
    expect(counts).toEqual({
      "Theme palette": 21,
      Page: 3,
      Header: 13,
      Progress: 9,
      "Form card": 7,
      Text: 13,
      Fields: 14,
      Buttons: 18,
      Messages: 4,
      "Repeating groups": 4,
      "Completion page": 5,
      Spacing: 2,
      Motion: 2,
    });
  });

  it("leaves out the 24 dropped hooks and the 11 of later phases", () => {
    const absent = [
      ...[
        "secondary",
        "secondary-hover",
        "secondary-active",
        "secondary-foreground",
        "danger-hover",
        "danger-active",
        "ghost-active",
        "info",
        "success",
        "warning",
        "warning-subtle",
        "warning-fg",
        "surface-hover",
      ].map((token) => `color-${token}`),
      "page-background",
      "label-gap",
      "choice-row-padding",
      "choice-row-edge",
      "choice-row-selected-background",
      "button-secondary-active-background",
      "button-min-width",
      "space-section-gap",
      "font-body",
      "font-heading",
      "page-background-image",
      "header-background-image",
      "print-font",
      "print-margin",
    ];
    for (const name of absent) expect(styleHookByName(name), name).toBeUndefined();
    const palette = STYLE_HOOKS.filter((entry) => entry.group === "Theme palette");
    expect(palette.length + 13).toBe(APPEARANCE_COLOR_TOKENS.length);
  });

  it("puts colours in the four mode sections only, and nothing else there", () => {
    expect(MODE_SECTIONS).toEqual(PALETTE_KINDS);
    for (const entry of STYLE_HOOKS) {
      const inModes = entry.sections.filter((section) => MODE_SECTIONS.includes(section as never));
      if (entry.type.kind === "color") {
        expect(entry.sections, entry.name).toEqual(MODE_SECTIONS);
      } else {
        expect(inModes, entry.name).toEqual([]);
        expect(entry.sections.length, entry.name).toBeGreaterThan(0);
      }
      for (const section of entry.sections) expect(STYLE_SECTIONS).toContain(section);
    }
  });

  it("lets the forced-colours section take widths and offsets only", () => {
    const forced = STYLE_HOOKS.filter((entry) => entry.sections.includes("forcedColors"));
    expect(forced.map((entry) => entry.name)).toEqual([
      "header-edge-width",
      "card-edge-width",
      "control-edge-width",
      "focus-ring-width",
      "focus-ring-offset",
      "button-primary-edge-width",
      "button-secondary-edge-width",
    ]);
  });

  it("keeps the floors the plan holds: type, target size, focus ring, motion and the column", () => {
    const range = (name: string): readonly [number, number] => {
      const type = styleHookByName(name)?.type;
      if (type === undefined || !("min" in type)) throw new Error(`${name} has no range`);
      return [type.min, type.max];
    };
    expect(range("label-size")[0]).toBe(1);
    expect(range("hint-size")).toEqual([0.875, 1.25]);
    expect(range("step-title-letter-spacing")).toEqual([0.12, 0.3]);
    expect(range("header-brand-letter-spacing")).toEqual([0.12, 0.3]);
    expect(range("control-height")[0]).toBe(24);
    expect(range("focus-ring-width")[0]).toBe(2);
    expect(range("motion-duration")[1]).toBe(300);
    expect(range("column-width")[1]).toBe(72);
  });

  it("names logical edges and values only", () => {
    for (const entry of STYLE_HOOKS) {
      expect(entry.name).not.toMatch(/left|right|top|bottom/u);
      if (entry.type.kind === "keyword") {
        expect(entry.type.values.join(" ")).not.toMatch(/left|right/u);
      }
    }
  });

  it("gives every row a default that its own validator accepts, under every Theme control", () => {
    for (const { label, appearance } of shippedAppearances()) {
      for (const entry of STYLE_HOOKS) {
        for (const section of entry.sections) {
          if (entry.type.kind === "color") {
            expect(["token", "hook"], entry.name).toContain(entry.default.kind);
            continue;
          }
          const fallback = styleDefaultValue(entry, appearance, section);
          const result = validateStyleValue(entry.type, fallback);
          expect(result, `${label} ${entry.name} ${section}`).toEqual({
            ok: true,
            value: fallback,
          });
        }
      }
    }
  });

  it("points a show-through default at another colour hook", () => {
    for (const entry of STYLE_HOOKS) {
      if (entry.default.kind !== "hook") continue;
      expect(styleHookByName(entry.default.hook)?.type.kind, entry.name).toBe("color");
    }
  });

  it("is pinned by its snapshot: names, types, ranges and sections", async () => {
    await expect(`${JSON.stringify(contractOf(STYLE_HOOKS), null, 2)}\n`).toMatchFileSnapshot(
      SNAPSHOT,
    );
  });

  it("breaks no file the snapshot accepts: a removed or narrowed hook needs its deprecation fields", () => {
    expect(BASELINE, "the registry snapshot is missing").toBeDefined();
    if (BASELINE === undefined) return;
    expect(contractBreaks(BASELINE, STYLE_HOOKS, TEMPLATE_VERSION)).toEqual([]);
    for (const entry of STYLE_HOOKS) {
      if (entry.replacedBy !== undefined) {
        expect(styleHookByName(entry.replacedBy), entry.name).toBeDefined();
      }
      if (entry.removedIn !== undefined) {
        expect(entry.deprecatedIn, entry.name).toBeDefined();
        expect(entry.removedIn).toBeGreaterThan(entry.deprecatedIn ?? Number.POSITIVE_INFINITY);
      }
    }
  });

  it.runIf(process.env["CI"] !== undefined && RESOLVED?.from === "worktree")(
    "reads its baseline from history in CI once the default branch holds the snapshot",
    () => {
      const branch = process.env["DEFAULT_BRANCH"] ?? "main";
      const relative = git(["ls-files", "--full-name", "--", SNAPSHOT_PATH])?.trim() ?? "";
      expect(
        git(["show", `origin/${branch}:${relative}`]),
        "CI fell back to the working tree's snapshot: fetch the default branch's history",
      ).toBeUndefined();
    },
  );

  it("holds a version bump to the deprecations the baseline announced", () => {
    const named = (name: string, overrides: Partial<StyleHook> = {}): StyleHook => {
      const base = styleHookByName(name);
      if (base === undefined) throw new Error(`${name} is missing`);
      return { ...base, ...overrides };
    };
    const radius = named("card-radius");
    const narrowRadius = named("card-radius", {
      type: { kind: "length", unit: "px", min: 0, max: 16 },
    });
    const plain = contractOf([radius, named("card-shadow")]);
    const announced = contractOf([
      named("card-radius", { deprecatedIn: 1 }),
      named("card-shadow", { deprecatedIn: 1 }),
    ]);
    const removed = named("card-shadow", { deprecatedIn: 1, removedIn: 2 });
    expect(contractBreaks(plain, [radius], 2)).toEqual([
      "card-shadow: deleted; keep the row and set removedIn",
    ]);
    expect(contractBreaks(announced, [radius], 2)).toEqual([
      "card-shadow: deleted; keep the row and set removedIn",
    ]);
    expect(contractBreaks(plain, [radius, removed], 2)).toEqual([
      "card-shadow: removed without deprecatedIn in an earlier version",
    ]);
    expect(contractBreaks(announced, [radius, removed], 2)).toEqual([]);
    expect(contractBreaks(plain, [narrowRadius, named("card-shadow")], 2)).toEqual([
      "card-radius: range narrowed without deprecatedIn in an earlier version",
    ]);
    expect(contractBreaks(announced, [narrowRadius, named("card-shadow")], 2)).toEqual([]);
    expect(contractBreaks(plain, [radius, named("card-shadow")], 2)).toEqual([]);
    expect(contractBreaks(plain, [radius], 1)).toEqual([
      "card-shadow: removed from the registry; keep the row and set removedIn",
    ]);
    expect(contractBreaks({ ...plain, templateVersion: 2 }, [radius], 1)).toEqual([
      "the template version went backwards",
    ]);
  });

  it("the breaking-change guard catches each way a hook can break", () => {
    const row = (overrides: Partial<StyleHook> = {}): StyleHook => {
      const base = styleHookByName("card-radius");
      if (base === undefined) throw new Error("card-radius is missing");
      return { ...base, ...overrides };
    };
    const before = contractOf([row()]).hooks[0];
    if (before === undefined) throw new Error("no row");
    expect(breakingChange(before, row())).toBeNull();
    expect(breakingChange(before, undefined)).toMatch(/removed/u);
    expect(breakingChange(before, row({ removedIn: 2 }))).toMatch(/deprecatedIn/u);
    expect(breakingChange(before, row({ type: { kind: "color" } }))).toMatch(/type/u);
    expect(breakingChange(before, row({ sections: [] }))).toMatch(/section/u);
    expect(
      breakingChange(before, row({ type: { kind: "length", unit: "px", min: 0, max: 16 } })),
    ).toMatch(/narrowed/u);
    expect(
      breakingChange(before, row({ type: { kind: "length", unit: "rem", min: 0, max: 32 } })),
    ).toMatch(/narrowed/u);
    expect(
      breakingChange(before, row({ type: { kind: "length", unit: "px", min: 0, max: 64 } })),
    ).toBeNull();
    expect(breakingChange(before, row({ deprecatedIn: 1, sections: [] }))).toMatch(/section/u);
    expect(breakingChange(before, row({ deprecatedIn: 1, type: { kind: "color" } }))).toMatch(
      /type/u,
    );
    expect(breakingChange(before, row({ deprecatedIn: 1 }))).toBeNull();
    expect(breakingChange(before, row({ deprecatedIn: 1, removedIn: 2 }))).toBeNull();
    expect(breakingChange(before, row({ deprecatedIn: 1, removedIn: 1 }))).toMatch(
      /within the template version/u,
    );
    expect(breakingChange(before, row({ deprecatedIn: 1, replacedBy: "card-shadow" }))).toMatch(
      /type/u,
    );
    expect(breakingChange(before, row({ deprecatedIn: 1, replacedBy: "nowhere" }))).toMatch(
      /names no hook/u,
    );
    const decimal = contractOf([row({ type: { kind: "number", min: 1, max: 2, integer: false } })])
      .hooks[0];
    if (decimal === undefined) throw new Error("no row");
    expect(
      breakingChange(decimal, row({ type: { kind: "number", min: 1, max: 2, integer: true } })),
    ).toMatch(/narrowed/u);
    expect(
      breakingChange(decimal, row({ type: { kind: "number", min: 0, max: 3, integer: false } })),
    ).toBeNull();
    const keyword = contractOf([row({ type: { kind: "keyword", values: ["a", "b"] } })]).hooks[0];
    if (keyword === undefined) throw new Error("no row");
    expect(breakingChange(keyword, row({ type: { kind: "keyword", values: ["a"] } }))).toMatch(
      /narrowed/u,
    );
  });
});
