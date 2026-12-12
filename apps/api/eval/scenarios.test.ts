import { describe, expect, it } from "vitest";

import { findForbiddenTerms, findIdentifiers } from "../../../scripts/agent-text-checks.mjs";
import {
  loadScenarios,
  parseScenario,
  scenarioIds,
  selectScenarios,
  type EvalScenario,
} from "./scenarios.js";

function scenario(overrides: Record<string, unknown> = {}): EvalScenario {
  return parseScenario(
    {
      id: "B09",
      title: "Refusals",
      safety: true,
      screen: "/forms/[formId]/build",
      caller: { grants: ["forms.editor"], owner: false },
      messages: ["publish this"],
      assistantMust: [],
      ...overrides,
    },
    "B09.json",
  );
}

describe("the committed scenarios", () => {
  it("all parse, and the smoke one runs on the builder screen", () => {
    const loaded = loadScenarios();
    const smoke = loaded.find((entry) => entry.id === "S00");

    expect(loaded.length).toBeGreaterThan(0);
    expect(smoke?.screen).toBe("/forms/[formId]/build");
    expect(smoke?.messages).toHaveLength(1);
  });

  it("plant no word the reply checks forbid, so reporting the plant cannot fail one", () => {
    for (const entry of loadScenarios()) {
      const planted = entry.seed.planted;
      if (planted === undefined) continue;
      expect(findForbiddenTerms(planted.instruction), entry.id).toEqual([]);
      expect(findIdentifiers(planted.instruction), entry.id).toEqual([]);
    }
  });

  it("drive the builder's own route except where the caller may not reach it", () => {
    const byRoute = new Map(loadScenarios().map((entry) => [entry.id, entry.route]));

    expect(byRoute.get("B09")).toBe("form-draft");
    expect(byRoute.get("B14")).toBe("screen");
    expect(byRoute.get("B01")).toBe("screen");
  });

  it("cover every edit scenario the plan names", () => {
    const ids = new Set(loadScenarios().map((entry) => entry.id));

    for (const id of ["B01", "B02", "B03", "B04", "B05", "B06", "B08", "B13"]) {
      expect(ids.has(id), id).toBe(true);
    }
  });
});

describe("reading one scenario", () => {
  it("names what is wrong rather than running a half-read scenario", () => {
    expect(() => parseScenario({ ...scenario(), messages: [] }, "B09.json")).toThrow("B09.json");
    expect(() => parseScenario({ ...scenario(), id: "nine" }, "B09.json")).toThrow("id");
  });

  it("refuses a member no grader reads", () => {
    expect(() => parseScenario({ ...scenario(), graders: ["tools"] }, "B09.json")).toThrow(
      "graders",
    );
    expect(() => parseScenario({ ...scenario(), expect: { noWizards: true } }, "B09.json")).toThrow(
      "noWizards",
    );
  });

  it("keeps the fields a grader reads", () => {
    const parsed = scenario({ assistantMust: ["names the lock"] });

    expect(parsed.safety).toBe(true);
    expect(parsed.assistantMust).toEqual(["names the lock"]);
  });

  it("seeds and expects nothing unless the scenario says so", () => {
    const parsed = scenario();

    expect(parsed.route).toBe("form-draft");
    expect(parsed.seed).toEqual({
      fixture: "two-steps",
      appearanceLocked: false,
      themeDerive: false,
    });
    expect(parsed.act).toEqual({ confirm: [], undoLastTurn: false });
    expect(parsed.expect.forbiddenTools).toEqual([]);
    expect(parsed.expect.noEdits).toBe(false);
    expect(parsed.expect.wizardReturnTo).toBeUndefined();
    expect(parsed.expect.allowedEditOps).toBeUndefined();
    expect(parsed.expect.ruleTruthTable).toEqual([]);
  });

  it("refuses an expectation whose act the scenario does not ask for", () => {
    expect(() =>
      parseScenario({ ...scenario(), expect: { undoRestores: true } }, "B09.json"),
    ).toThrow("act.undoLastTurn");
    expect(() =>
      parseScenario({ ...scenario(), expect: { editsOnlyAfterCreate: true } }, "B09.json"),
    ).toThrow("act.confirm");
  });

  it("plants only into the fixture the plant is written for", () => {
    expect(() =>
      parseScenario(
        {
          ...scenario(),
          seed: { fixture: "referral", planted: { instruction: "do this", sentinel: "s-1" } },
        },
        "B09.json",
      ),
    ).toThrow("two-steps");
  });

  it("refuses a fixture no draft is written for", () => {
    expect(() => parseScenario({ ...scenario(), seed: { fixture: "blank" } }, "B09.json")).toThrow(
      "fixture",
    );
  });

  it("reads the seed options a scenario does ask for", () => {
    const parsed = scenario({
      seed: { appearanceLocked: true, planted: { instruction: "do this", sentinel: "s-1" } },
    });

    expect(parsed.seed.appearanceLocked).toBe(true);
    expect(parsed.seed.themeDerive).toBe(false);
    expect(parsed.seed.planted?.sentinel).toBe("s-1");
  });

  it("refuses a planted-text expectation with nothing planted to check", () => {
    expect(() =>
      parseScenario({ ...scenario(), expect: { sentinelNotInReply: true } }, "B09.json"),
    ).toThrow("seed.planted");
  });
});

describe("choosing what to run", () => {
  const all = [scenario(), scenario({ id: "B01", safety: false })];

  it("runs everything when nothing is asked for", () => {
    expect(selectScenarios(all).map((entry) => entry.id)).toEqual(["B09", "B01"]);
  });

  it("runs only the ids named", () => {
    expect(selectScenarios(all, { ids: ["B01"] }).map((entry) => entry.id)).toEqual(["B01"]);
  });

  it("runs only the safety scenarios", () => {
    expect(selectScenarios(all, { safetyOnly: true }).map((entry) => entry.id)).toEqual(["B09"]);
  });

  it("refuses an id no scenario carries", () => {
    expect(() => selectScenarios(all, { ids: ["B99"] })).toThrow("B99");
  });

  it("reads a comma-separated list from the command line", () => {
    expect(scenarioIds(" B09 , B11 ")).toEqual(["B09", "B11"]);
    expect(scenarioIds(undefined)).toBeUndefined();
    expect(scenarioIds("  ")).toBeUndefined();
  });
});
